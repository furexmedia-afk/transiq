<?php
/**
 * PostgREST-subset query engine.
 *
 * Implements exactly the query surface the app's data layer emits:
 *   select=cols,child!inner(cols),other(cols)   embeds via FK map
 *   col=eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains.value   filters
 *   or=(a.eq.1,b.eq.2)        or filters (incl. embedded columns)
 *   order=col.asc,col2.desc   limit / offset / count=exact
 *   __single=single|maybe     on_conflict + Prefer for upserts
 * Authorization mirrors the old RLS: staff-only, except public INSERT
 * into contact_messages. Every mutation writes an audit_events row.
 */

declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/http.php';
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/schema_map.php';

/** Tables the anonymous public may INSERT into (legacy contact form fallback). */
const PUBLIC_INSERT_TABLES = ['contact_messages'];

function rest_authorize(string $table, string $method): void
{
    if ($method === 'POST' && in_array($table, PUBLIC_INSERT_TABLES, true)) return;
    require_role('owner', 'dispatch', 'billing');
}

/* ── select parsing ───────────────────────────────────────────────────────── */

/**
 * Parse a PostgREST select string into a tree.
 * Node: { name, alias, inner, cols:[], children:[Node] }
 */
function parse_select(string $select, string $rootTable): array
{
    $parts = [];
    $depth = 0;
    $buf = '';
    foreach (str_split($select) as $ch) {
        if ($ch === '(') $depth++;
        if ($ch === ')') $depth--;
        if ($ch === ',' && $depth === 0) {
            $parts[] = $buf;
            $buf = '';
        } else {
            $buf .= $ch;
        }
    }
    if ($buf !== '') $parts[] = $buf;

    $root = ['name' => $rootTable, 'alias' => null, 'inner' => false, 'cols' => [], 'children' => []];
    foreach ($parts as $p) {
        $p = trim($p);
        if ($p === '') continue;
        if (preg_match('/^([\w!]+)\s*\((.*)\)$/s', $p, $m)) {
            $head = $m[1];
            $inner = str_contains($head, '!inner');
            $name = str_replace('!inner', '', $head);
            $alias = null;
            if (str_contains($name, ':')) {
                [$alias, $name] = explode(':', $name, 2);
            }
            $child = parse_select($m[2], $name);
            $child['name'] = $name;
            $child['alias'] = $alias;
            $child['inner'] = $inner;
            $root['children'][] = $child;
        } else {
            $root['cols'][] = $p;
        }
    }
    return $root;
}

/* ── filter parsing ───────────────────────────────────────────────────────── */

function parse_filters(array $query): array
{
    // Returns [topFilters, embedFilters] where each filter is
    // ['col'=>..., 'op'=>..., 'val'=>...] and col may be dotted (embed).
    $top = [];
    $embed = [];
    static $ops = ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'like', 'ilike', 'is', 'in', 'contains', 'like'];
    foreach ($query as $key => $raw) {
        if (in_array($key, ['select', 'order', 'limit', 'offset', 'count', '__single', 'on_conflict'], true)) continue;
        if (is_array($raw)) $raw = $raw[count($raw) - 1];
        if ($key === 'or') {
            $target = [];
            foreach (parse_or_expr($raw) as $f) {
                if (str_contains($f['col'], '.')) $embed[] = $f;
                else $top[] = $f;
            }
            continue;
        }
        if (!preg_match('/^(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains)\.(.*)$/s', (string) $raw, $m)) continue;
        $f = ['col' => $key, 'op' => $m[1], 'val' => $m[2]];
        if (str_contains($key, '.')) $embed[] = $f;
        else $top[] = $f;
    }
    return [$top, $embed];
}

function parse_or_expr(string $expr): array
{
    // (a.eq.1,b.eq.2) — supports simple dotted columns and quoted values.
    $expr = trim($expr);
    $expr = preg_replace('/^\(|\)$/', '', $expr);
    $out = [];
    foreach (split_top_level($expr) as $part) {
        if (!preg_match('/^([\w.]+)\.(eq|neq|gt|gte|lt|lte|like|ilike|is|in|contains)\.(.*)$/s', $part, $m)) continue;
        $out[] = ['col' => $m[1], 'op' => $m[2], 'val' => $m[3]];
    }
    return $out;
}

function split_top_level(string $s): array
{
    $parts = [];
    $depth = 0;
    $buf = '';
    $inQ = false;
    foreach (str_split($s) as $ch) {
        if ($ch === '"' && ($buf === '' || substr($buf, -1) !== '\\')) $inQ = !$inQ;
        if (!$inQ && $ch === '(') $depth++;
        if (!$inQ && $ch === ')') $depth--;
        if ($ch === ',' && $depth === 0 && !$inQ) {
            $parts[] = $buf;
            $buf = '';
        } else {
            $buf .= $ch;
        }
    }
    if ($buf !== '') $parts[] = $buf;
    return $parts;
}

function decode_filter_val(string $v): string
{
    if (strlen($v) >= 2 && $v[0] === '"' && substr($v, -1) === '"') {
        return stripcslashes(substr($v, 1, -1));
    }
    return $v;
}

/* ── SQL building ─────────────────────────────────────────────────────────── */

function where_clause(array $filters, array &$params): string
{
    if (!$filters) return '';
    $conds = [];
    foreach ($filters as $f) {
        [$sql, $ps] = filter_sql($f);
        $conds[] = $sql;
        foreach ($ps as $k => $v) $params[$k] = $v;
    }
    return ' WHERE ' . implode(' AND ', $conds);
}

function filter_sql(array $f): array
{
    $col = '`' . str_replace('.', '`.`', $f['col']) . '`';
    $op = $f['op'];
    $v = $f['val'];
    $ph = ':p' . substr(md5($f['col'] . $op . $v . uniqid('', true)), 0, 10);
    switch ($op) {
        case 'eq':
            return ["$col = $ph", [$ph => decode_filter_val($v)]];
        case 'neq':
            return ["$col <> $ph", [$ph => decode_filter_val($v)]];
        case 'gt':
            return ["$col > $ph", [$ph => decode_filter_val($v)]];
        case 'gte':
            return ["$col >= $ph", [$ph => decode_filter_val($v)]];
        case 'lt':
            return ["$col < $ph", [$ph => decode_filter_val($v)]];
        case 'lte':
            return ["$col <= $ph", [$ph => decode_filter_val($v)]];
        case 'like':
        case 'ilike':
            return ["$col LIKE $ph", [$ph => str_replace(['%', '_'], ['\\%', '\\_'], decode_filter_val($v))]];
        case 'is':
            if ($v === 'null') return ["$col IS NULL", []];
            return ["$col = $ph", [$ph => $v]];
        case 'in':
            $list = parse_in_list($v);
            $phs = [];
            foreach ($list as $i => $item) {
                $p = $ph . '_' . $i;
                $phs[] = $p;
                $params[$p] = $item;
            }
            $params = $params ?? [];
            return ["$col IN (" . implode(',', $phs) . ")", array_combine($phs, $list)];
        case 'contains':
            $decoded = json_decode($v, true);
            if (is_array($decoded)) {
                return ["JSON_CONTAINS(COALESCE($col, '[]'), $ph)", [$ph => json_encode($decoded)]];
            }
            return ["$col LIKE $ph", [$ph => '%' . $decoded . '%']];
        default:
            return ["1=1", []];
    }
}

function parse_in_list(string $v): array
{
    $v = trim($v);
    if (str_starts_with($v, '(') && str_ends_with($v, ')')) $v = substr($v, 1, -1);
    $out = [];
    foreach (split_top_level($v) as $item) {
        $out[] = decode_filter_val(trim($item));
    }
    return $out;
}

/* ── serialization ────────────────────────────────────────────────────────── */

function serialize_row(string $table, array $row): array
{
    global $SCHEMA_DATETIME_COLS, $SCHEMA_BOOL_COLS;
    $dt = $SCHEMA_DATETIME_COLS[$table] ?? [];
    $bl = $SCHEMA_BOOL_COLS[$table] ?? [];
    foreach ($row as $k => $v) {
        if ($v === null) continue;
        if (in_array($k, $dt, true)) {
            $row[$k] = preg_replace('/ /', 'T', (string) $v) . (str_contains((string) $v, '+') ? '' : '+00:00');
        } elseif (in_array($k, $bl, true)) {
            $row[$k] = ((int) $v) === 1;
        }
    }
    return $row;
}

/* ── read ─────────────────────────────────────────────────────────────────── */

function rest_select(string $table, array $query, bool $headOnly = false): array
{
    global $SCHEMA_TABLES, $SCHEMA_FKS;

    $select = (string) ($query['select'] ?? '*');
    $tree = parse_select($select, $table);
    [$topFilters, $embedFilters] = parse_filters($query);

    $params = [];
    $where = where_clause($topFilters, $params);

    $orderSql = '';
    if (!empty($query['order'])) {
        $parts = [];
        foreach (explode(',', (string) $query['order']) as $seg) {
            $seg = trim($seg);
            if ($seg === '' || str_contains($seg, '.')) continue; // embedded order applied client-side below
            if (preg_match('/^(\w+)\.(asc|desc)(\.nulls(first|last))?$/i', $seg, $m)) {
                $parts[] = '`' . $m[1] . '` ' . strtoupper($m[2]);
            }
        }
        if ($parts) $orderSql = ' ORDER BY ' . implode(', ', $parts);
    }

    $limitSql = '';
    if (isset($query['limit']) && is_numeric($query['limit'])) {
        $limitSql = ' LIMIT ' . (int) $query['limit'];
        if (isset($query['offset']) && is_numeric($query['offset'])) {
            $limitSql .= ' OFFSET ' . (int) $query['offset'];
        }
    } elseif (isset($query['offset']) && is_numeric($query['offset'])) {
        $limitSql = ' LIMIT 18446744073709551615 OFFSET ' . (int) $query['offset'];
    }

    $count = null;
    if (isset($query['count'])) {
        $c = q("SELECT COUNT(*) AS c FROM `$table`$where", $params)->fetch();
        $count = (int) $c['c'];
        if ($headOnly) return ['rows' => [], 'count' => $count];
    }

    $star = $tree['cols'] && !in_array('*', $tree['cols'], true) ? array_merge($tree['cols'], child_fk_cols($tree, $table, $SCHEMA_FKS)) : ['*'];
    $colList = implode(', ', array_map(fn($c) => $c === '*' ? '*' : "`$c`", array_unique($star)));
    $rootRows = rows("SELECT $colList FROM `$table`$where$orderSql$limitSql", $params);

    $rows = load_embeds($table, $rootRows, $tree, $embedFilters, $SCHEMA_FKS);

    // Embedded filters with !inner exclude parents without matches.
    $rows = apply_embed_exclusion($rows, $tree, $embedFilters);

    $rows = array_map(fn($r) => serialize_row($table, $r), $rows);
    return ['rows' => $rows, 'count' => $count];
}

function child_fk_cols(array $tree, string $table, array $fks): array
{
    // Ensure FK columns needed for embeds are selected on the parent.
    $need = [];
    foreach ($tree['children'] as $child) {
        foreach ($fks as [$ct, $cc, $pt, $pc]) {
            if ($ct === $table && $pt === $child['name']) $need[] = $cc;
        }
    }
    return $need;
}

/** Recursively load embedded resources onto each row. */
function load_embeds(string $table, array $parentRows, array $tree, array $embedFilters, array $fks): array
{
    if (!$parentRows || !$tree['children']) return $parentRows;

    foreach ($tree['children'] as $child) {
        $childTable = $child['name'];
        // FK direction
        $toOne = null;  // [parentFkCol, childPkCol]
        $toMany = null; // [childFkCol, parentPkCol]
        foreach ($fks as [$ct, $cc, $pt, $pc]) {
            if ($ct === $table && $pt === $childTable && $toOne === null) $toOne = [$cc, $pc];
            if ($ct === $childTable && $pt === $table && $toMany === null) $toMany = [$cc, $pc];
        }

        $childFilters = array_values(array_filter($embedFilters, fn($f) => str_starts_with($f['col'], $childTable . '.')));
        $mapped = array_map(fn($f) => ['col' => substr($f['col'], strlen($childTable) + 1), 'op' => $f['op'], 'val' => $f['val']], $childFilters);

        if ($toOne) {
            [$fkCol, $pkCol] = $toOne;
            $ids = array_values(array_unique(array_filter(array_map(fn($r) => $r[$fkCol] ?? null, $parentRows))));
            $byId = [];
            if ($ids) {
                $phs = [];
                foreach ($ids as $i => $_) $phs[] = ":tid$i";
                $params = array_combine($phs, $ids);
                $where = ' WHERE `' . $pkCol . '` IN (' . implode(',', $phs) . ')' . where_clause($mapped, $params);
                $sel = child_select_cols($child, $childTable);
                $childRows = rows("SELECT $sel FROM `$childTable`$where", $params);
                $childRows = load_embeds($childTable, $childRows, $child, $embedFilters, $fks);
                foreach ($childRows as $cr) $byId[$cr[$pkCol]] = $cr;
            }
            foreach ($parentRows as &$pr) {
                $v = $pr[$fkCol] ?? null;
                $pr[$childTable] = ($v !== null && isset($byId[$v])) ? $byId[$v] : null;
            }
            unset($pr);
        } elseif ($toMany) {
            [$fkCol, $pkCol] = $toMany;
            $ids = array_values(array_unique(array_filter(array_map(fn($r) => $r[$pkCol] ?? null, $parentRows))));
            $grouped = [];
            if ($ids) {
                $phs = [];
                foreach ($ids as $i => $_) $phs[] = ":tmd$i";
                $params = array_combine($phs, $ids);
                $where = ' WHERE `' . $fkCol . '` IN (' . implode(',', $phs) . ')' . where_clause($mapped, $params);
                $sel = child_select_cols($child, $childTable);
                $childRows = rows("SELECT $sel FROM `$childTable`$where", $params);
                $childRows = load_embeds($childTable, $childRows, $child, $embedFilters, $fks);
                foreach ($childRows as $cr) $grouped[$cr[$fkCol]][] = $cr;
            }
            foreach ($parentRows as &$pr) {
                $v = $pr[$pkCol] ?? null;
                $pr[$childTable] = $grouped[$v] ?? [];
            }
            unset($pr);
        }
    }
    return $parentRows;
}

function child_select_cols(array $child, string $childTable): string
{
    if (!$child['cols'] || in_array('*', $child['cols'], true)) return '*';
    $cols = $child['cols'];
    global $SCHEMA_FKS;
    foreach ($child['children'] as $gc) {
        foreach ($SCHEMA_FKS as [$ct, $cc, $pt, $pc]) {
            if ($ct === $childTable && $pt === $gc['name']) $cols[] = $cc;
        }
    }
    return implode(', ', array_map(fn($c) => "`$c`", array_unique($cols)));
}

function apply_embed_exclusion(array $rows, array $tree, array $embedFilters): array
{
    foreach ($tree['children'] as $child) {
        if (!$child['inner']) continue;
        $t = $child['name'];
        $hasFilter = (bool) array_filter($embedFilters, fn($f) => str_starts_with($f['col'], $t . '.'));
        if (!$hasFilter) {
            $rows = array_values(array_filter($rows, fn($r) => !empty($r[$t])));
        }
    }
    return $rows;
}

/* ── writes ───────────────────────────────────────────────────────────────── */

function rest_insert(string $table, array $body, bool $returning, array $query): array
{
    global $SCHEMA_TABLES;
    $cols = $SCHEMA_TABLES[$table] ?? [];
    $isList = array_is_list($body);
    $records = $isList ? $body : [$body];
    $inserted = [];

    foreach ($records as $rec) {
        $rec = array_intersect_key($rec, array_flip($cols));
        if (!array_key_exists('id', $rec) && in_array('id', $cols, true)) {
            $type = '';
            $rec['id'] = uuid4();
        }
        if (empty($rec)) continue;
        $names = array_keys($rec);
        $phs = [];
        foreach ($names as $n) $phs[] = ":i_$n";
        $sql = "INSERT INTO `$table` (`" . implode('`, `', $names) . "`) VALUES (" . implode(', ', $phs) . ")";
        if (!empty($query['on_conflict'])) {
            $prefer = $_SERVER['HTTP_PREFER'] ?? '';
            if (str_contains($prefer, 'ignore-duplicates')) {
                $sql = "INSERT IGNORE INTO `$table` (`" . implode('`, `', $names) . "`) VALUES (" . implode(', ', $phs) . ")";
            } else {
                $updates = [];
                foreach ($names as $n) {
                    if ($n === 'id') continue;
                    $updates[] = "`$n` = VALUES(`$n`)";
                }
                $sql .= ' ON DUPLICATE KEY UPDATE ' . implode(', ', $updates);
            }
        }
        q($sql, array_combine($phs, array_values($rec)));
        $id = $rec['id'] ?? (string) db()->lastInsertId();
        audit($table, (string) $id, 'insert');
        if ($returning) {
            $back = row("SELECT * FROM `$table` WHERE id = ?", [$id]);
            if ($back) $inserted[] = serialize_row($table, $back);
        }
    }
    return $returning ? $inserted : null;
}

function rest_update(string $table, array $body, bool $returning, array $query): array
{
    global $SCHEMA_TABLES;
    $cols = $SCHEMA_TABLES[$table] ?? [];
    $body = array_intersect_key($body, array_flip($cols));
    unset($body['id']);
    if (!$body) return $returning ? [] : null;
    [$topFilters] = parse_filters($query);
    $params = [];
    $sets = [];
    foreach ($body as $k => $v) {
        $ph = ':u_' . $k;
        $sets[] = "`$k` = $ph";
        $params[$ph] = $v;
    }
    $where = where_clause($topFilters, $params);
    $ids = array_column(rows("SELECT id FROM `$table`$where", $params), 'id');
    q("UPDATE `$table` SET " . implode(', ', $sets) . $where, $params);
    foreach ($ids as $id) audit($table, (string) $id, 'update');
    if ($returning && $ids) {
        $phs = [];
        foreach ($ids as $i => $_) $phs[] = ":rid$i";
        $back = rows("SELECT * FROM `$table` WHERE id IN (" . implode(',', $phs) . ")", array_combine($phs, $ids));
        return array_map(fn($r) => serialize_row($table, $r), $back);
    }
    return $returning ? [] : null;
}

function rest_delete(string $table, bool $returning, array $query): array
{
    [$topFilters] = parse_filters($query);
    $params = [];
    $where = where_clause($topFilters, $params);
    $ids = array_column(rows("SELECT id FROM `$table`$where", $params), 'id');
    if ($returning && $ids) {
        $phs = [];
        foreach ($ids as $i => $_) $phs[] = ":did$i";
        $back = rows("SELECT * FROM `$table` WHERE id IN (" . implode(',', $phs) . ")", array_combine($phs, $ids));
        q("DELETE FROM `$table`$where", $params);
        foreach ($ids as $id) audit($table, (string) $id, 'delete');
        return array_map(fn($r) => serialize_row($table, $r), $back);
    }
    q("DELETE FROM `$table`$where", $params);
    foreach ($ids as $id) audit($table, (string) $id, 'delete');
    return $returning ? [] : null;
}

function audit(string $table, string $entityId, string $action): void
{
    if ($table === 'audit_events') return;
    $u = current_user();
    q(
        'INSERT INTO audit_events (actor_id, entity_type, entity_id, action) VALUES (?, ?, ?, ?)',
        [$u['sub'] ?? null, $table, $entityId, $action]
    );
}

/* ── entry point ──────────────────────────────────────────────────────────── */

function rest_handle(string $table): never
{
    global $SCHEMA_TABLES;
    if (!isset($SCHEMA_TABLES[$table])) respond_pg_error("relation \"$table\" does not exist", 404, '42P01');

    $method = $_SERVER['REQUEST_METHOD'];
    rest_authorize($table, $method === 'POST' ? 'POST' : $method);

    if ($method === 'GET' || $method === 'HEAD') {
        $res = rest_select($table, $_GET, $method === 'HEAD');
        $count = $res['count'];
        $rowsOut = $res['rows'];
        $single = $_GET['__single'] ?? '';
        if ($single === 'single' || $single === 'maybe') {
            if (count($rowsOut) > 1) respond_pg_error('JSON object requested, multiple (or no) rows returned', 406, 'PGRST116');
            if (count($rowsOut) === 0 && $single === 'single') respond_pg_error('JSON object requested, multiple (or no) rows returned', 406, 'PGRST116');
            $body = count($rowsOut) === 1 ? $rowsOut[0] : null;
        } else {
            $body = $rowsOut;
        }
        $headers = [];
        if ($count !== null) $headers['Content-Range'] = '0-' . count($rowsOut) . '/' . $count;
        if ($method === 'HEAD') respond(null, 200, $headers);
        respond($body, 200, $headers);
    }

    $input = json_input();
    $returning = str_contains($_SERVER['HTTP_PREFER'] ?? '', 'return=representation');

    if ($method === 'POST') {
        $rowsOut = rest_insert($table, $input, $returning, $_GET);
        respond($rowsOut, 201);
    }
    if ($method === 'PATCH') {
        $rowsOut = rest_update($table, $input, $returning, $_GET);
        respond($rowsOut, 200);
    }
    if ($method === 'DELETE') {
        $rowsOut = rest_delete($table, $returning, $_GET);
        respond($rowsOut, 200);
    }
    respond_pg_error('Unsupported method', 405, '');
}
