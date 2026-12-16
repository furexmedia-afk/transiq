import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Calculator,
  Calendar,
  CheckCircle2,
  FilePlus2,
  Info,
  Loader2,
  Lock,
  PenLine,
  PenTool,
  Plus,
  ShieldCheck,
  Trash2,
  Truck,
  Type,
  UploadCloud,
  UserCheck,
  UserPlus,
  Users,
  Video,
  Shield,
} from 'lucide-react'
import { formatDateCentral, todayISOCentral } from '@/lib/time'
import { wordmark, COMPANY_NAME, COMPANY_ADDRESS, COMPANY_MC, COMPANY_PHONE_PRIMARY, COMPANY_USDOT } from '@/config/company'
import { DocBrand } from '@/components/site/DocumentHeader'
import { Button } from '@/components/site/Button'
import { ConsentNote } from '@/components/site/ConsentNote'
import { trackEvent } from '@/lib/analytics'

/**
 * Insurance Application & Rate Check — public underwriting form.
 * 1:1 replica of the legacy insurance_agreement.php 5-step wizard
 * (light theme). Renders standalone (no public site chrome), exactly
 * like the legacy page. The legacy anti-copy shield is intentionally
 * NOT replicated. On submit, the form POSTs to the public
 * `insurance-agreement-submit` edge function, which generates the binder
 * PDF, stores it, and emails the onboarding inbox with the PDF attached
 * (same email the legacy insurance_gen.php pipeline sends).
 */

const LIGHT_CSS = `
  .ins-grid-bg {
    background-color: #f8fafc;
    background-image:
      linear-gradient(rgba(15, 23, 42, 0.04) 1px, transparent 1px),
      linear-gradient(90deg, rgba(15, 23, 42, 0.04) 1px, transparent 1px);
    background-size: 40px 40px;
  }
  .card-white {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    box-shadow: 0 4px 15px -2px rgba(0, 0, 0, 0.05), 0 2px 6px -2px rgba(0, 0, 0, 0.03);
  }
  .btn-3d { transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1); }
  .btn-3d:hover { transform: translateY(-2px); box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15); }

  .stepper-tab {
    background: #ffffff;
    border: 1.5px solid #e2e8f0;
    border-radius: 16px;
    padding: 12px 14px;
    display: flex;
    align-items: center;
    gap: 10px;
    transition: all 0.2s ease;
    cursor: pointer;
    box-shadow: 0 2px 4px rgba(0,0,0,0.02);
    text-align: left;
  }
  .stepper-tab:hover { border-color: #0f172a; background: #f8fafc; }
  .stepper-tab.active {
    background: #0f172a !important;
    border-color: #0f172a !important;
    color: #ffffff !important;
    box-shadow: 0 6px 18px rgba(15, 23, 42, 0.2);
  }
  .stepper-tab.active span { color: #ffffff !important; }
  .stepper-tab.completed { border-color: #cbd5e1; background: #f8fafc; }

  .stepper-num {
    width: 30px;
    height: 30px;
    border-radius: 10px;
    background: #f1f5f9;
    color: #0f172a;
    border: 1px solid #cbd5e1;
    display: flex;
    align-items: center;
    justify-content: center;
    font-family: 'Space Grotesk', sans-serif;
    font-weight: 700;
    font-size: 0.85rem;
    flex-shrink: 0;
  }
  .stepper-tab.active .stepper-num { background: #ffffff; color: #0f172a; border-color: #ffffff; font-weight: 800; }
  .stepper-tab.completed .stepper-num { background: #0f172a; color: #ffffff; border-color: #0f172a; }

  .form-step { display: none; animation: insFadeInStep 0.25s cubic-bezier(0.16, 1, 0.3, 1); }
  .form-step.active { display: block; }
  @keyframes insFadeInStep {
    from { opacity: 0; transform: translateY(8px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .light-field-input {
    width: 100%;
    padding: 12px 16px;
    font-family: 'Inter', sans-serif;
    font-size: 0.95rem;
    font-weight: 500;
    color: #0f172a;
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    border-radius: 12px;
    outline: none;
    transition: all 0.2s ease;
  }
  .light-field-input::placeholder { color: #94a3b8; font-weight: 400; }
  .light-field-input:hover { border-color: #94a3b8; }
  .light-field-input:focus { border-color: #0f172a; box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.1); }

  select.light-field-input {
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%230f172a'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 14px center;
    background-size: 16px;
    padding-right: 40px;
  }
  select.light-field-input optgroup { color: #64748b; font-weight: bold; }

  .option-tile {
    background: #ffffff;
    border: 1.5px solid #cbd5e1;
    border-radius: 14px;
    padding: 14px 16px;
    cursor: pointer;
    transition: all 0.2s ease;
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .option-tile:hover { border-color: #0f172a; background: #f8fafc; }
  .option-tile.selected, .option-tile.checked {
    border-color: #0f172a;
    background: #0f172a;
    color: #ffffff !important;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.15);
  }
  .option-tile.selected span, .option-tile.checked span { color: #ffffff !important; }

  .check-box-custom {
    width: 20px;
    height: 20px;
    border: 2px solid #cbd5e1;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.2s ease;
    background: #ffffff;
  }
  .check-box-custom svg { opacity: 0; }
  .option-tile.checked .check-box-custom { background: #ffffff; border-color: #ffffff; color: #0f172a; }
  .option-tile.checked .check-box-custom svg { opacity: 1; }

  .radio-dot-custom {
    width: 20px;
    height: 20px;
    border: 2px solid #cbd5e1;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all 0.2s ease;
    background: #ffffff;
  }
  .option-tile.selected .radio-dot-custom { border-color: #ffffff; background: #ffffff; }
  .radio-dot-custom::after {
    content: '';
    width: 8px;
    height: 8px;
    background: #0f172a;
    border-radius: 50%;
    display: none;
  }
  .option-tile.selected .radio-dot-custom::after { display: block; }

  .signature-field {
    font-family: 'Brush Script MT', 'Segoe Script', cursive, serif;
    font-size: 1.45rem;
    letter-spacing: 1px;
    font-style: italic;
  }

  .repeater-card {
    background: #f8fafc;
    border: 1.5px solid #e2e8f0;
    border-radius: 18px;
    padding: 20px;
    transition: all 0.25s ease;
  }
  .repeater-card:hover { border-color: #cbd5e1; background: #ffffff; }

  .ins-label { display: block; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #1e293b; margin-bottom: 0.5rem; }
  .ins-label-sm { display: block; font-size: 0.68rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #1e293b; margin-bottom: 0.375rem; }
  /* ══ Round-5 theme skin — approved palette only ═══════════════════════ */
  .ins-grid-bg {
    background-color: #ffffff;
    background-image: none;
  }
  .card-white {
    background: #ffffff;
    border: 1px solid #e5e5e5;
    border-radius: 18px;
    box-shadow: 0 1px 2px rgba(30, 30, 30, 0.04);
  }
  .ins-label, .ins-label-sm { color: #1e1e1e; }
  .ins-label-sm { color: #555555; }

  .light-field-input {
    background: #ffffff;
    border: 1px solid #e5e5e5;
    border-radius: 10px;
    color: #1e1e1e;
    font-family: 'Inter', ui-sans-serif, system-ui, sans-serif;
    font-weight: 500;
  }
  .light-field-input::placeholder { color: #6b6b6b; font-weight: 400; }
  .light-field-input:hover { border-color: #c9c9c9; }
  .light-field-input:focus {
    border-color: #f23621;
    box-shadow: 0 0 0 3px rgba(180, 18, 17, 0.16);
    outline: none;
  }
  select.light-field-input {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' stroke='%231e1e1e'%3E%3Cpath stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 9l-7 7-7-7'%3E%3C/path%3E%3C/svg%3E");
  }
  select.light-field-input optgroup { color: #555555; }

  .option-tile {
    background: #ffffff;
    border: 1px solid #e5e5e5;
    border-radius: 12px;
    color: #1e1e1e;
  }
  .option-tile:hover { border-color: #c9c9c9; background: #f6f6f6; }
  .option-tile.selected, .option-tile.checked {
    background: #fbedec;
    border-color: #f23621;
    color: #1e1e1e !important;
    box-shadow: none;
  }
  .option-tile.selected span, .option-tile.checked span { color: #1e1e1e !important; }

  .check-box-custom {
    background: #ffffff;
    border: 2px solid #c9c9c9;
    border-radius: 6px;
  }
  .option-tile.selected .check-box-custom,
  .option-tile.checked .check-box-custom {
    background: #212121;
    border-color: #f23621;
    color: #ffffff;
  }
  .radio-dot-custom { border: 2px solid #c9c9c9; background: #ffffff; }
  .option-tile.selected .radio-dot-custom,
  .option-tile.checked .radio-dot-custom { border-color: #f23621; }
  .option-tile.selected .radio-dot-custom::after,
  .option-tile.checked .radio-dot-custom::after { background: #212121; }

  .stepper-tab {
    background: #ffffff;
    border: 1px solid #e5e5e5;
    border-radius: 12px;
    color: #1e1e1e;
    box-shadow: none;
  }
  .stepper-tab:hover { border-color: #c9c9c9; background: #f6f6f6; }
  .stepper-tab.active {
    background: #212121 !important;
    border-color: #f23621 !important;
    color: #ffffff !important;
    box-shadow: 0 6px 18px -10px rgba(180, 18, 17, 0.6);
  }
  .stepper-tab.active span { color: #ffffff !important; }
  .stepper-tab.completed { background: #f6f6f6; border-color: #e5e5e5; color: #1e1e1e; }
  .stepper-num {
    background: #fbedec;
    color: #f23621;
    border: 1px solid #f5c4c1;
    border-radius: 8px;
    font-family: var(--lg-font-display, 'Stack Sans Notch', sans-serif);
    font-weight: 700;
  }
  .stepper-tab.active .stepper-num { background: #ffffff; color: #212121; border-color: #ffffff; }
  .stepper-tab.completed .stepper-num { background: #212121; color: #ffffff; border-color: #212121; }

  .repeater-card { background: #f6f6f6; border: 1px solid #e5e5e5; border-radius: 12px; }
  .signature-field {
    background: #ffffff;
    border: 1px dashed #c9c9c9;
    border-radius: 12px;
    color: #1e1e1e;
  }
  .signature-field:focus-within, .signature-field.active { border-color: #f23621; }
  .btn-3d { transition: none; }
  @media (prefers-reduced-motion: reduce) {
    .form-step { animation: none; }
    .btn-3d, .stepper-tab, .option-tile { transition: none; }
  }
`

const VEHICLE_TYPES: Array<{ group: string; options: Array<[string, string]> }> = [
  {
    group: 'Class 7 & 8 Heavy Units (26,001+ lbs)',
    options: [
      ['Semi-Tractor (Day Cab)', 'Semi-Tractor / Day Cab (Class 8)'],
      ['Semi-Tractor (Sleeper Berth)', 'Semi-Tractor / Sleeper Berth (Class 8)'],
      ['Heavy Dump Truck', 'Heavy Dump Truck / Tri-Axle'],
      ['Heavy Auto Transporter', 'Heavy Auto Transporter / Stinger Steer'],
      ['Concrete Mixer / Specialty', 'Concrete Mixer / Specialty Heavy Unit'],
      ['Garbage / Refuse Truck', 'Garbage / Refuse Truck'],
    ],
  },
  {
    group: 'Class 4–6 Medium Duty (14,001–26,000 lbs)',
    options: [
      ['Box Truck (Non-CDL)', 'Box Truck / Straight Truck (Non-CDL <26k lbs)'],
      ['Box Truck (CDL Class B)', 'Box Truck / Straight Truck (CDL Class B)'],
      ['Refrigerated Box Truck', 'Refrigerated Box Truck (Reefer Straight)'],
      ['Flatbed Straight Truck', 'Flatbed / Stake Body Straight Truck'],
      ['Hotshot Pickup Truck', 'Hotshot Pickup Truck (Class 3–5)'],
      ['Tow Truck / Wrecker', 'Tow Truck / Wrecker / Rollback'],
      ['Bucket Truck / Utility', 'Bucket Truck / Utility Service Truck'],
    ],
  },
  {
    group: 'Class 1–3 Light Commercial (Up to 14,000 lbs)',
    options: [
      ['Cargo Van / High Roof', 'Cargo Van / Extended High-Roof Van'],
      ['Sprinter Van', 'Sprinter Van / Expediter Van'],
      ['Passenger Van / Shuttle', 'Passenger Van / Commercial Shuttle'],
      ['Pickup Truck (Service Use)', 'Pickup Truck (Commercial / Service Use)'],
    ],
  },
]

const GVWR_CLASSES: Array<{ group: string; options: Array<[string, string]> }> = [
  {
    group: 'Light Duty (Class 1–3: Up to 14,000 lbs)',
    options: [
      ['Class 1 (0 - 6,000 lbs)', 'Class 1 (0 – 6,000 lbs) Light Pickups / Utility Vans'],
      ['Class 2 (6,001 - 10,000 lbs)', 'Class 2 (6,001 – 10,000 lbs) Cargo Vans / Pickups'],
      ['Class 3 (10,001 - 14,000 lbs)', 'Class 3 (10,001 – 14,000 lbs) High-Roof Vans / Hotshots'],
    ],
  },
  {
    group: 'Medium Duty (Class 4–6: 14,001–26,000 lbs)',
    options: [
      ['Class 4 (14,001 - 16,000 lbs)', 'Class 4 (14,001 – 16,000 lbs) Light Box Trucks'],
      ['Class 5 (16,001 - 19,500 lbs)', 'Class 5 (16,001 – 19,500 lbs) Medium Duty Box / Rollbacks'],
      ['Class 6 (19,501 - 26,000 lbs)', 'Class 6 (19,501 – 26,000 lbs) Heavy Non-CDL Box Trucks'],
    ],
  },
  {
    group: 'Heavy Duty (Class 7–8: 26,001+ lbs)',
    options: [
      ['Class 7 (26,001 - 33,000 lbs)', 'Class 7 (26,001 – 33,000 lbs) CDL Class B Straight Trucks'],
      ['Class 8 (33,001+ lbs)', 'Class 8 (33,001+ lbs) Heavy Semis & Tractors'],
    ],
  },
]

const TRAILER_TYPES: Array<[string, string]> = [
  ['Dry Van', "53' Dry Van"],
  ['Refrigerated (Reefer)', 'Refrigerated (Reefer)'],
  ['Flatbed / Step Deck', 'Flatbed / Step Deck / Drop Deck'],
  ['Auto Transporter', 'Auto Transporter / Car Hauler'],
  ['Container Chassis', 'Container Chassis / Intermodal'],
  ['Pneumatic / Dry Bulk Tanker', 'Pneumatic / Dry Bulk Tanker'],
  ['Liquid Tanker', 'Liquid Tanker (Hazmat / Non-Hazmat)'],
  ['Hotshot Gooseneck / Lowboy', 'Hotshot Gooseneck / Lowboy'],
  ['Livestock Trailer', 'Livestock / Cattle Trailer'],
  ['Other Specialized Trailer', 'Other Specialized Trailer'],
]

const TELEMATICS_OPTIONS = ['Dual-Facing Dashcams', 'Speed Governors (65-68 mph)', 'ELD Integrated (Samsara/Motive)']
const ENDORSEMENT_OPTIONS = [
  'Refrigerated Breakdown (Reefer Spoilage)',
  'Debris Removal & Pollutant Cleanup',
  'Earned Freight Coverage',
  'Diminishing Deductible Program',
]
const STEP_TITLES = [
  '1. Business, USDOT & Garaging Details',
  '2. Current Insurance Cost Baseline',
  '3. Vehicle & Equipment Schedule',
  '4. Driver Schedule (CDL & Non-CDL)',
  '5. Requested Limits & Submission',
]
const STEP_TAB_LABELS = ['Business & Garaging', 'Current Insurance', 'Vehicles & Equipment', 'Drivers', 'Limits & Submit']

interface VehicleEntry {
  id: number
  type: string
  ymm: string
  vin: string
  gvwr: string
  ownership: string
  physDamage: 'yes' | 'no'
  statedValue: string
  deductible: string
  lienholder: string
}
interface TrailerEntry {
  id: number
  type: string
  value: string
  deductible: string
  ownership: string
}
interface DriverEntry {
  id: number
  name: string
  dob: string
  license: string
  cls: string
  experience: string
  mvr: string
}

const makeVehicle = (id: number): VehicleEntry => ({
  id, type: 'Semi-Tractor (Day Cab)', ymm: '', vin: '', gvwr: 'Class 8 (33,001+ lbs)',
  ownership: 'Financed (Lienholder Required)', physDamage: 'yes', statedValue: '', deductible: '$2,500', lienholder: '',
})
const makeTrailer = (id: number): TrailerEntry => ({
  id, type: 'Dry Van', value: '', deductible: '$2,500', ownership: 'Owned',
})
const makeDriver = (id: number): DriverEntry => ({
  id, name: '', dob: '', license: '', cls: 'CDL Class A', experience: '3-5 Years', mvr: 'Clean MVR / No Violations',
})

const US_DATE_LONG = formatDateCentral(new Date(), 'long', '')
const US_DATE_SHORT = formatDateCentral(new Date(), 'short', '')
const YYYYMMDD = todayISOCentral().replaceAll('-', '')

const readBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : result)
    }
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })

function FieldLabel({ children, htmlFor, required }: { children: React.ReactNode; htmlFor?: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="ins-label">
      {children}
      {required ? <span className="text-danger-ink"> *</span> : null}
    </label>
  )
}

const Check = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.5} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M20 6L9 17l-5-5" />
  </svg>
)

export default function InsuranceAgreement() {
  const [step, setStep] = useState(1)
  const idCounter = useRef(10)
  const nextId = () => ++idCounter.current

  // Step 1
  const [legalName, setLegalName] = useState('')
  const [usdotMc, setUsdotMc] = useState('')
  // §4 · the Insurance banner hands the business ZIP to step 1 (`?zip=12345`)
  const [searchParams] = useSearchParams()
  const zipFromBanner = (searchParams.get('zip') ?? '').replace(/\D/g, '').slice(0, 5)
  const [garagingZip, setGaragingZip] = useState(zipFromBanner)
  const [yardSecurity, setYardSecurity] = useState('Fenced & Gated Yard with Cameras')
  // Step 2
  const [currentlyInsured, setCurrentlyInsured] = useState<'Yes' | 'No'>('No')
  const [currentCarrier, setCurrentCarrier] = useState('')
  const [policyExpiration, setPolicyExpiration] = useState('')
  const [monthlyCost, setMonthlyCost] = useState('')
  const [yearlyCost, setYearlyCost] = useState('')
  // Step 3
  const [vehicles, setVehicles] = useState<VehicleEntry[]>([makeVehicle(1)])
  const [trailers, setTrailers] = useState<TrailerEntry[]>([makeTrailer(1)])
  const [telematics, setTelematics] = useState<string[]>([])
  // Step 5
  const [commodity, setCommodity] = useState('')
  const [operatingRadius, setOperatingRadius] = useState('Long Haul OTR (500+ Miles)')
  const [hazmat, setHazmat] = useState('No Hazmat')
  const [liabilityLimit, setLiabilityLimit] = useState('$1,000,000')
  const [cargoLimit, setCargoLimit] = useState('$100,000')
  const [endorsements, setEndorsements] = useState<string[]>([])
  const [documents, setDocuments] = useState<File[]>([])
  // Step 4
  const [drivers, setDrivers] = useState<DriverEntry[]>([makeDriver(1)])
  // Contact & signature
  const [contactName, setContactName] = useState('')
  const [contactPhone, setContactPhone] = useState('')
  const [contactEmail, setContactEmail] = useState('')
  const [consentAccuracy, setConsentAccuracy] = useState(true)
  const [consentFmcsa, setConsentFmcsa] = useState(true)
  const [consentCommunication, setConsentCommunication] = useState(true)
  const [signature, setSignature] = useState('')
  const [printName, setPrintName] = useState('')
  // Honeypot
  const [dispatchCompany, setDispatchCompany] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [success, setSuccess] = useState<{ ref: string } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const pct = (step / 5) * 100
  const jumpToStep = useCallback((n: number) => {
    setStep(Math.min(5, Math.max(1, n)))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    document.body.style.backgroundColor = '#f8fafc'
    return () => {
      document.body.style.backgroundColor = ''
    }
  }, [])

  const toggleInList = (list: string[], value: string): string[] =>
    list.includes(value) ? list.filter((v) => v !== value) : [...list, value]

  const updateVehicle = (id: number, patch: Partial<VehicleEntry>) =>
    setVehicles((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)))
  const updateTrailer = (id: number, patch: Partial<TrailerEntry>) =>
    setTrailers((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  const updateDriver = (id: number, patch: Partial<DriverEntry>) =>
    setDrivers((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)))

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return
    setFileError(null)
    const next = [...documents]
    for (const file of Array.from(incoming)) {
      const okType = /\.(pdf|png|jpe?g)$/i.test(file.name) || ['application/pdf', 'image/png', 'image/jpeg'].includes(file.type)
      if (!okType) {
        setFileError(`"${file.name}" is not a PDF, PNG or JPG file.`)
        continue
      }
      if (file.size > 6_000_000) {
        setFileError(`"${file.name}" is larger than 6MB.`)
        continue
      }
      next.push(file)
    }
    const total = next.reduce((sum, f) => sum + f.size, 0)
    if (total > 9_000_000) {
      setFileError('Attachments total more than 9MB — please attach fewer or smaller files.')
      return
    }
    setDocuments(next.slice(0, 4))
  }

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    addFiles(e.dataTransfer.files)
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (submitting) return
    if (!/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(contactEmail.trim())) {
      setSubmitError('Please enter a valid email address — required to process the application.')
      jumpToStep(5)
      return
    }
    if (legalName.trim().length < 2) {
      setSubmitError('Company legal name is required.')
      jumpToStep(1)
      return
    }
    if (signature.trim().length < 2) {
      setSubmitError('Please type your full name to sign.')
      return
    }
    if (printName.trim().length < 2) {
      setSubmitError('Please print your full legal name.')
      return
    }
    if (!consentAccuracy || !consentFmcsa || !consentCommunication) {
      setSubmitError('All three consent boxes must be accepted to submit the application.')
      return
    }
    setSubmitError(null)
    setSubmitting(true)

    let payloadDocs: Array<{ name: string; contentBase64: string; contentType: string }> = []
    try {
      payloadDocs = await Promise.all(
        documents.map(async (f) => ({
          name: f.name,
          contentBase64: await readBase64(f),
          contentType: f.type || (/\.png$/i.test(f.name) ? 'image/png' : /\.jpe?g$/i.test(f.name) ? 'image/jpeg' : 'application/pdf'),
        })),
      )
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not read an attachment.')
      setSubmitting(false)
      return
    }

    const supabaseUrl = ((import.meta.env.VITE_API_BASE as string | undefined) ?? '').replace(/\/+$/, '') || window.location.origin
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
    if (!supabaseUrl) {
      setSubmitError(`Backend is not configured. Please call ${COMPANY_PHONE_PRIMARY} and we will take your application by phone.`)
      setSubmitting(false)
      return
    }

    try {
      const response = await fetch(`${supabaseUrl}/api/functions/v1/insurance-agreement-submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(anonKey ? { apikey: anonKey } : {}) },
        body: JSON.stringify({
          legalName: legalName.trim(),
          usdotMc: usdotMc.trim(),
          garagingZip: garagingZip.trim(),
          yardSecurity,
          currentlyInsured,
          currentCarrier: currentCarrier.trim(),
          policyExpiration,
          monthlyCost,
          yearlyCost,
          vehicles: vehicles.map(({ type, ymm, vin, gvwr, ownership, physDamage, statedValue, deductible, lienholder }) => ({
            type, ymm, vin: vin.trim().toUpperCase(), gvwr, ownership, physDamage, statedValue, deductible, lienholder,
          })),
          trailers: trailers.map(({ type, value, deductible, ownership }) => ({ type, value, deductible, ownership })),
          drivers: drivers.map(({ name, dob, license, cls, experience, mvr }) => ({
            name: name.trim(),
            dob: dob.trim(),
            license: license.trim().toUpperCase(),
            cls,
            experience,
            mvr,
          })),
          telematics,
          commodity: commodity.trim(),
          operatingRadius,
          hazmat,
          liabilityLimit,
          cargoLimit,
          endorsements,
          contactName: contactName.trim(),
          contactPhone: contactPhone.trim(),
          contactEmail: contactEmail.trim().toLowerCase(),
          signature: signature.trim(),
          printName: printName.trim(),
          documents: payloadDocs,
          dispatchCompany,
        }),
      })
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; ref?: string; error?: string }
      if (!response.ok || !body.ok) {
        setSubmitError(body.error ?? `Submission failed — please try again or call ${COMPANY_PHONE_PRIMARY}.`)
        setSubmitting(false)
        return
      }
      trackEvent('insurance_application_submit', { dispatch_company: dispatchCompany })
      setSuccess({ ref: body.ref ?? `INS-${YYYYMMDD}` })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch {
      setSubmitError('Network error — please check your connection and try again.')
      setSubmitting(false)
    }
  }

  const topBar = (
    <>
      {/* Dedicated Top Bar */}
      <div className="card-white rounded-2xl px-6 py-4 mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <DocBrand textClass="font-display text-base font-bold uppercase tracking-wider leading-none text-ink" />
          {wordmark && !COMPANY_NAME && (
            <span className="font-display text-base font-bold uppercase tracking-wider leading-none text-ink">{wordmark}</span>
          )}
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 bg-surface-pale rounded-full text-xs text-ink font-medium border border-line">
            <Calendar className="w-3.5 h-3.5 text-body" aria-hidden="true" />
            <span>{US_DATE_LONG}</span>
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-surface-pale rounded-full text-xs text-ink font-medium border border-line">
            <span className="w-2 h-2 rounded-full bg-brand" aria-hidden="true" />
            <span>Binder #INS-{YYYYMMDD}</span>
          </div>
          <Button to="/insurance" variant="secondary" size="sm" icon={<ArrowLeft size={14} strokeWidth={2.4} />}>
            Return to Site
          </Button>
        </div>
      </div>
    </>
  )

  if (success) {
    return (
      <div className="ins-grid-bg min-h-screen text-ink antialiased">
        <style>{LIGHT_CSS}</style>
        <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
          {topBar}
          <div className="card-white rounded-3xl px-6 py-16 sm:px-12 text-center">
            <CheckCircle2 className="mx-auto h-16 w-16 text-success-ink" strokeWidth={1.6} aria-hidden="true" />
            <h1 className="mt-6 text-3xl sm:text-4xl font-black tracking-tight text-ink" style={{ fontFamily: 'var(--lg-font-display)' }}>
              Application Received
            </h1>
            <p className="mt-3 text-sm text-body max-w-md mx-auto leading-relaxed">
              Thank you{contactName ? `, ${contactName.split(' ')[0]}` : ''}. Our underwriting team has received your application and will contact you shortly at{' '}
              <span className="font-bold text-ink">{contactEmail}</span>.
            </p>
            <div className="mt-6 inline-flex items-center gap-3 rounded-2xl border border-line bg-surface-pale px-6 py-3">
              <span className="text-[10px] font-bold uppercase tracking-widest text-body">Reference</span>
              <span className="font-mono text-sm font-bold text-ink">{success.ref}</span>
            </div>
            <p className="mt-4 text-[11px] text-body">Please keep this reference number for your records.</p>
            <div className="mt-8">
              <Button to="/insurance" variant="primary" icon={<ArrowLeft size={16} strokeWidth={2.4} />}>
                Return to Site
              </Button>
            </div>
          </div>
          <footer className="mt-12 text-center text-xs text-body pb-8 border-t border-line pt-6">
            © 2026. All rights reserved. Commercial Transportation Broker • {COMPANY_MC} • USDOT {COMPANY_USDOT} • {COMPANY_ADDRESS} • {COMPANY_PHONE_PRIMARY}
          </footer>
        </main>
      </div>
    )
  }

  const stepTab = (n: number, label: string) => {
    const state = n === step ? 'active' : n < step ? 'completed' : ''
    return (
      <button type="button" key={n} data-step={n} className={`stepper-tab ${state}`} onClick={() => jumpToStep(n)} aria-label={`Go to step ${n}: ${label}`}>
        <div className="stepper-num">{n}</div>
        <div className="flex flex-col min-w-0">
          <span className="text-[10px] uppercase tracking-wider font-semibold">Step {n}</span>
          <span className="text-xs sm:text-sm font-bold truncate">{label}</span>
        </div>
      </button>
    )
  }

  const sectionHeader = (icon: React.ReactNode, title: string, sub: string, right?: React.ReactNode) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-6 border-b border-line">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-ink text-white flex items-center justify-center flex-shrink-0">{icon}</div>
        <div>
          <h3 className="text-lg sm:text-xl font-bold text-ink">{title}</h3>
          <p className="text-xs text-body">{sub}</p>
        </div>
      </div>
      {right}
    </div>
  )

  const navButtons = (isLast: boolean) => (
    <div className="flex items-center justify-between">
      {step > 1 ? (
        <Button type="button" variant="secondary" onClick={() => jumpToStep(step - 1)} icon={<ArrowLeft size={16} strokeWidth={2.4} />}>
          Previous
        </Button>
      ) : (
        <span />
      )}
      {isLast ? (
        <div className="flex flex-col items-end gap-2">
        <Button
          type="submit"
          variant="primary"
          disabled={submitting}
          icon={submitting ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <CheckCircle2 size={16} strokeWidth={2.4} aria-hidden="true" />}
        >
          {submitting ? 'Submitting…' : 'Submit Application'}
        </Button>
        <ConsentNote terms className="text-right" />
        </div>
      ) : (
        <Button type="button" variant="primary" onClick={() => jumpToStep(step + 1)} icon={<ArrowRight size={16} strokeWidth={2.4} />}>
          Next Step
        </Button>
      )}
    </div>
  )

  return (
    <div className="ins-grid-bg min-h-screen text-ink antialiased">
      <style>{LIGHT_CSS}</style>
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 relative">
        {topBar}

        {/* Clean Form Header Banner */}
        <div className="card-white rounded-3xl p-6 sm:p-8 mb-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider text-ink border border-line bg-surface-pale mb-2">
              <ShieldCheck className="w-3 h-3 text-ink" aria-hidden="true" />
              Commercial Quote Application
            </span>
            <h1 className="text-2xl sm:text-4xl font-black text-ink tracking-tight mt-1" style={{ fontFamily: 'var(--lg-font-display)' }}>
              Insurance Application &amp; Rate Check
            </h1>
            <p className="text-xs sm:text-sm text-body mt-1.5 max-w-2xl leading-relaxed">
              Complete details below for Cargo Vans, Box Trucks, Hotshots, and Semi-Trucks.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-ink bg-surface-pale px-4 py-2 rounded-2xl border border-line w-fit">
            <Lock className="w-4 h-4 text-success-ink" aria-hidden="true" />
            <span className="font-bold">256-Bit SSL Encrypted</span>
          </div>
        </div>

        {/* Stepper Progress Bar */}
        <div className="mb-6">
          <div className="flex items-center justify-between text-xs text-ink mb-2">
            <span className="font-bold text-ink">{STEP_TITLES[step - 1]}</span>
            <span className="font-bold text-ink">Step {step} of 5 ({pct}%)</span>
          </div>
          <div className="w-full h-2.5 bg-line rounded-full overflow-hidden">
            <div className="h-full bg-brand transition-all duration-300 rounded-full" style={{ width: `${pct}%` }} />
          </div>
        </div>

        {/* Stepper Tab Navigation */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mb-8">
          {STEP_TAB_LABELS.map((label, i) => stepTab(i + 1, label))}
        </div>

        {/* Form Element */}
        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
          {/* Honeypot — real applicants never see or fill this */}
          <input
            type="text"
            name="dispatch_company"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={dispatchCompany}
            onChange={(e) => setDispatchCompany(e.target.value)}
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, opacity: 0 }}
          />

          {/* ================= STEP 1 ================= */}
          <div id="step-1" className={`form-step ${step === 1 ? 'active' : ''}`}>
            <div className="card-white rounded-3xl p-6 sm:p-10 mb-8 space-y-6">
              {sectionHeader(<Building2 className="w-5 h-5" aria-hidden="true" />, 'Business Identification & Garaging Zip Code', 'Provide legal USDOT details and vehicle overnight parking location.')}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <FieldLabel htmlFor="legal_name" required>Company Legal Name</FieldLabel>
                  <input id="legal_name" type="text" value={legalName} onChange={(e) => setLegalName(e.target.value)} placeholder="e.g. RK TRANSPORT LLC" className="light-field-input font-bold" />
                </div>
                <div>
                  <FieldLabel htmlFor="usdot_mc">USDOT / MC Number</FieldLabel>
                  <input id="usdot_mc" type="text" value={usdotMc} onChange={(e) => setUsdotMc(e.target.value)} placeholder="e.g. USDOT 3849120 / MC 102938" className="light-field-input" autoComplete="off" />
                </div>
                <div>
                  <FieldLabel htmlFor="garaging_zip">Garaging Zip Code (Overnight Parking)</FieldLabel>
                  <input id="garaging_zip" type="text" value={garagingZip} onChange={(e) => setGaragingZip(e.target.value.replace(/\D/g, '').slice(0, 5))} maxLength={5} inputMode="numeric" placeholder="e.g. 75001" className="light-field-input font-bold" autoComplete="postal-code" />
                </div>
                <div>
                  <FieldLabel htmlFor="parking_security">Overnight Yard Security</FieldLabel>
                  <select id="parking_security" value={yardSecurity} onChange={(e) => setYardSecurity(e.target.value)} className="light-field-input font-medium">
                    <option value="Fenced & Gated Yard with Cameras">Fenced &amp; Gated Yard with Cameras</option>
                    <option value="Private Terminal / Facility">Private Terminal / Facility</option>
                    <option value="Public Truck Stop / Unsecured Yard">Public Truck Stop / Unsecured Yard</option>
                    <option value="Private Residence / Driveway">Private Residence / Driveway</option>
                  </select>
                </div>
              </div>
            </div>
            {navButtons(false)}
          </div>

          {/* ================= STEP 2 ================= */}
          <div id="step-2" className={`form-step ${step === 2 ? 'active' : ''}`}>
            <div className="card-white rounded-3xl p-6 sm:p-10 mb-8 space-y-6">
              {sectionHeader(<Calculator className="w-5 h-5" aria-hidden="true" />, 'Insurance Status & Monthly/Yearly Cost Baseline', 'Helps underwriters benchmark cost savings against your current policy.')}
              <div className="space-y-3">
                <span className="ins-label">Is the carrier currently insured?</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label id="insured-yes-tile" className={`option-tile justify-center p-4 ${currentlyInsured === 'Yes' ? 'selected' : ''}`}>
                    <input type="radio" name="currently_insured" value="Yes" checked={currentlyInsured === 'Yes'} onChange={() => setCurrentlyInsured('Yes')} className="hidden" />
                    <div className="radio-dot-custom mr-3" />
                    <span className="text-sm font-bold">Yes, Currently Insured</span>
                  </label>
                  <label id="insured-no-tile" className={`option-tile justify-center p-4 ${currentlyInsured === 'No' ? 'selected' : ''}`}>
                    <input type="radio" name="currently_insured" value="No" checked={currentlyInsured === 'No'} onChange={() => setCurrentlyInsured('No')} className="hidden" />
                    <div className="radio-dot-custom mr-3" />
                    <span className="text-sm font-bold">No, New Authority / Uninsured</span>
                  </label>
                </div>
              </div>

              {currentlyInsured === 'Yes' && (
                <div className="p-6 rounded-2xl border-2 border-line bg-surface-pale space-y-4">
                  <div className="flex items-center gap-2 pb-3 border-b border-line text-xs text-ink font-bold uppercase tracking-wider">
                    <Info className="w-4 h-4 text-ink" aria-hidden="true" />
                    <span>Expiring Policy Details</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div>
                      <FieldLabel htmlFor="current_carrier">Current Insurance Carrier Name</FieldLabel>
                      <input id="current_carrier" type="text" value={currentCarrier} onChange={(e) => setCurrentCarrier(e.target.value)} placeholder="e.g. Progressive, Canal, Great West" className="light-field-input font-medium" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="policy_expiration">Policy Expiration Date</FieldLabel>
                      <input id="policy_expiration" type="date" value={policyExpiration} onChange={(e) => setPolicyExpiration(e.target.value)} className="light-field-input font-medium" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="monthly_cost">How Much Do You Pay Monthly? ($)</FieldLabel>
                      <input id="monthly_cost" type="number" min={0} inputMode="numeric" value={monthlyCost} onChange={(e) => setMonthlyCost(e.target.value)} placeholder="e.g. 1450" className="light-field-input font-bold text-ink" />
                    </div>
                    <div>
                      <FieldLabel htmlFor="yearly_cost">How Much Does It Cost You Yearly? ($)</FieldLabel>
                      <input id="yearly_cost" type="number" min={0} inputMode="numeric" value={yearlyCost} onChange={(e) => setYearlyCost(e.target.value)} placeholder="e.g. 17400" className="light-field-input font-bold text-ink" />
                    </div>
                  </div>
                </div>
              )}
            </div>
            {navButtons(false)}
          </div>

          {/* ================= STEP 3 ================= */}
          <div id="step-3" className={`form-step ${step === 3 ? 'active' : ''}`}>
            <div className="card-white rounded-3xl p-6 sm:p-10 mb-8 space-y-8">
              {sectionHeader(
                <Truck className="w-5 h-5" aria-hidden="true" />,
                'Vehicle & Equipment Schedule',
                'Add power units and specify Physical Damage (Comp & Collision) options.',
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider text-ink bg-surface-pale border border-line w-fit">
                  <Shield className="w-3.5 h-3.5 text-ink" aria-hidden="true" />
                  <span>Physical Damage Optional / Custom Per Unit</span>
                </span>,
              )}

              {/* Power Units */}
              <div className="space-y-5">
                <div className="space-y-5">
                  {vehicles.map((vehicle, index) => (
                    <div key={vehicle.id} className="vehicle-item repeater-card space-y-4">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-line gap-2">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="px-3 py-1 rounded-md text-[11px] font-black uppercase tracking-wider bg-ink text-white">POWER UNIT #{index + 1}</span>
                          {vehicle.physDamage === 'yes' ? (
                            <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase border border-ink bg-ink text-white">Physical Damage: Comp &amp; Collision Included</span>
                          ) : (
                            <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase border border-line bg-surface-pale text-ink">Liability &amp; Cargo Only (No Comp/Collision)</span>
                          )}
                        </div>
                        {vehicles.length > 1 && (
                          <button type="button" onClick={() => setVehicles((prev) => prev.filter((v) => v.id !== vehicle.id))} className="text-danger-ink hover:text-danger-ink text-xs font-bold inline-flex items-center gap-1 underline transition-colors">
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove Unit</span>
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                        <div>
                          <label className="ins-label-sm" htmlFor={`vehicle_type_${vehicle.id}`}>Vehicle Type</label>
                          <select id={`vehicle_type_${vehicle.id}`} value={vehicle.type} onChange={(e) => updateVehicle(vehicle.id, { type: e.target.value })} className="light-field-input font-bold">
                            {VEHICLE_TYPES.map(({ group, options }) => (
                              <optgroup key={group} label={group}>
                                {options.map(([value, label]) => (
                                  <option key={value} value={value}>{label}</option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`vehicle_ymm_${vehicle.id}`}>Year, Make &amp; Model</label>
                          <input id={`vehicle_ymm_${vehicle.id}`} type="text" value={vehicle.ymm} onChange={(e) => updateVehicle(vehicle.id, { ymm: e.target.value })} placeholder="e.g. 2023 Freightliner Cascadia" className="light-field-input font-medium" />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`vehicle_vin_${vehicle.id}`}>Full 17-Digit VIN</label>
                          <input id={`vehicle_vin_${vehicle.id}`} type="text" maxLength={17} value={vehicle.vin} onChange={(e) => updateVehicle(vehicle.id, { vin: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} placeholder="1FTBF2U80PKA12345" className="light-field-input font-mono uppercase font-bold" autoComplete="off" spellCheck={false} />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`vehicle_gvwr_${vehicle.id}`}>Weight Class (GVWR)</label>
                          <select id={`vehicle_gvwr_${vehicle.id}`} value={vehicle.gvwr} onChange={(e) => updateVehicle(vehicle.id, { gvwr: e.target.value })} className="light-field-input font-medium">
                            {GVWR_CLASSES.map(({ group, options }) => (
                              <optgroup key={group} label={group}>
                                {options.map(([value, label]) => (
                                  <option key={value} value={value}>{label}</option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="ins-label-sm" htmlFor={`vehicle_ownership_${vehicle.id}`}>Ownership / Lien Status</label>
                          <select id={`vehicle_ownership_${vehicle.id}`} value={vehicle.ownership} onChange={(e) => updateVehicle(vehicle.id, { ownership: e.target.value })} className="light-field-input font-medium">
                            <option value="Financed (Lienholder Required)">Financed (Bank / Lender Loss Payee Required)</option>
                            <option value="Leased">Leased Equipment</option>
                            <option value="Owned Outright">Owned Outright (No Lienholder)</option>
                          </select>
                        </div>
                      </div>

                      {/* Physical Damage Selection Box */}
                      <div className="p-4 rounded-xl border border-line bg-white space-y-3 shadow-sm">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-xs font-bold uppercase tracking-wider text-ink flex items-center gap-1.5">
                            <Shield className="w-4 h-4 text-ink" aria-hidden="true" />
                            <span>Physical Damage Option (Comp &amp; Collision)</span>
                          </span>
                          <span className="text-[10px] text-body font-semibold">Fixes / Replaces Your Truck</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className={`option-tile p-3 ${vehicle.physDamage === 'yes' ? 'selected' : ''}`}>
                            <input type="radio" name={`phys_damage_${vehicle.id}`} value="yes" checked={vehicle.physDamage === 'yes'} onChange={() => updateVehicle(vehicle.id, { physDamage: 'yes' })} className="hidden" />
                            <div className="radio-dot-custom" />
                            <span className="text-xs font-bold leading-snug">INCLUDE Full Physical Damage (Comp &amp; Collision)</span>
                          </label>
                          <label className={`option-tile p-3 ${vehicle.physDamage === 'no' ? 'selected' : ''}`}>
                            <input type="radio" name={`phys_damage_${vehicle.id}`} value="no" checked={vehicle.physDamage === 'no'} onChange={() => updateVehicle(vehicle.id, { physDamage: 'no' })} className="hidden" />
                            <div className="radio-dot-custom" />
                            <span className="text-xs font-semibold leading-snug">Liability &amp; Cargo Only (No Physical Damage)</span>
                          </label>
                        </div>

                        {vehicle.physDamage === 'yes' && (
                          <div className="pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="ins-label-sm" htmlFor={`vehicle_value_${vehicle.id}`}>Stated Truck Value ($)</label>
                              <input id={`vehicle_value_${vehicle.id}`} type="text" inputMode="numeric" value={vehicle.statedValue} onChange={(e) => updateVehicle(vehicle.id, { statedValue: e.target.value })} placeholder="e.g. 85,000" className="light-field-input font-bold text-ink" autoComplete="off" />
                            </div>
                            <div>
                              <label className="ins-label-sm" htmlFor={`vehicle_deductible_${vehicle.id}`}>Deductible Choice</label>
                              <select id={`vehicle_deductible_${vehicle.id}`} value={vehicle.deductible} onChange={(e) => updateVehicle(vehicle.id, { deductible: e.target.value })} className="light-field-input font-medium">
                                <option value="$1,000">$1,000 Deductible</option>
                                <option value="$2,500">$2,500 Deductible (Standard)</option>
                                <option value="$5,000">$5,000 Deductible</option>
                              </select>
                            </div>
                            <div>
                              <label className="ins-label-sm" htmlFor={`vehicle_lienholder_${vehicle.id}`}>Lender / Lienholder Name</label>
                              <input id={`vehicle_lienholder_${vehicle.id}`} type="text" value={vehicle.lienholder} onChange={(e) => updateVehicle(vehicle.id, { lienholder: e.target.value })} placeholder="e.g. Ally Bank / BMO" className="light-field-input font-medium" autoComplete="off" />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <button type="button" onClick={() => setVehicles((prev) => [...prev, makeVehicle(nextId())])} className="inline-flex items-center gap-2 text-xs font-bold text-ink bg-white hover:bg-surface-pale border-2 border-line hover:border-ink px-5 py-2.5 rounded-xl transition-all shadow-sm">
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>+ Add Another Truck / Power Unit</span>
                </button>
              </div>

              {/* Separate Trailer Schedule */}
              <div className="p-5 rounded-2xl border-2 border-line bg-surface-pale/70 space-y-4">
                <div className="border-b border-line pb-3">
                  <h4 className="text-xs sm:text-sm font-bold text-ink uppercase tracking-wider flex items-center gap-2">
                    <Truck className="w-4 h-4 text-ink" aria-hidden="true" />
                    <span>Separate Trailer Schedule &amp; Physical Damage</span>
                  </h4>
                  <p className="text-[11px] text-body mt-0.5">Configure separate trailers (Dry Vans, Reefers, Flatbeds, Chassis) for Physical Damage.</p>
                </div>

                <div className="space-y-4">
                  {trailers.map((trailer, index) => (
                    <div key={trailer.id} className="trailer-item repeater-card bg-white space-y-3 border border-line">
                      <div className="flex justify-between items-center pb-2 border-b border-line gap-2 flex-wrap">
                        <span className="text-xs font-bold text-ink uppercase tracking-wider">TRAILER #{index + 1} SCHEDULE</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold bg-surface-pale text-ink border border-line px-2.5 py-0.5 rounded-full uppercase">Comp &amp; Collision Available</span>
                          {trailers.length > 1 && (
                            <button type="button" onClick={() => setTrailers((prev) => prev.filter((t) => t.id !== trailer.id))} className="text-danger-ink hover:text-danger-ink text-xs font-bold inline-flex items-center gap-1 underline transition-colors">
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="ins-label-sm" htmlFor={`trailer_type_${trailer.id}`}>Trailer Type</label>
                          <select id={`trailer_type_${trailer.id}`} value={trailer.type} onChange={(e) => updateTrailer(trailer.id, { type: e.target.value })} className="light-field-input font-bold">
                            {TRAILER_TYPES.map(([value, label]) => (
                              <option key={value} value={value}>{label}</option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`trailer_value_${trailer.id}`}>Trailer Stated Value ($)</label>
                          <input id={`trailer_value_${trailer.id}`} type="text" inputMode="numeric" value={trailer.value} onChange={(e) => updateTrailer(trailer.id, { value: e.target.value })} placeholder="e.g. 35,000" className="light-field-input font-bold text-ink" autoComplete="off" />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`trailer_deductible_${trailer.id}`}>Trailer Deductible</label>
                          <select id={`trailer_deductible_${trailer.id}`} value={trailer.deductible} onChange={(e) => updateTrailer(trailer.id, { deductible: e.target.value })} className="light-field-input font-medium">
                            <option value="$1,000">$1,000 Deductible</option>
                            <option value="$2,500">$2,500 Deductible</option>
                            <option value="$5,000">$5,000 Deductible</option>
                          </select>
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`trailer_ownership_${trailer.id}`}>Ownership / Interchange</label>
                          <select id={`trailer_ownership_${trailer.id}`} value={trailer.ownership} onChange={(e) => updateTrailer(trailer.id, { ownership: e.target.value })} className="light-field-input font-medium">
                            <option value="Owned">Owned Trailer</option>
                            <option value="Leased / Financed">Leased / Financed</option>
                            <option value="Non-Owned / Trailer Interchange">Trailer Interchange / Non-Owned</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button type="button" onClick={() => setTrailers((prev) => [...prev, makeTrailer(nextId())])} className="inline-flex items-center gap-2 text-xs font-bold text-ink bg-white hover:bg-surface-pale border-2 border-line hover:border-ink px-4 py-2 rounded-xl transition-all shadow-sm">
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>+ Add Another Trailer to Schedule</span>
                </button>
              </div>

              {/* Safety & Telematics */}
              <div className="p-5 rounded-2xl border border-line bg-surface-pale space-y-3">
                <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
                  <Video className="w-4 h-4 text-ink" aria-hidden="true" />
                  <span>Safety &amp; Telematics Discounts (Qualify for 5%–15% Savings)</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  {TELEMATICS_OPTIONS.map((option) => {
                    const checked = telematics.includes(option)
                    return (
                      <label key={option} className={`option-tile p-3 ${checked ? 'checked' : ''}`}>
                        <input type="checkbox" checked={checked} onChange={() => setTelematics((prev) => toggleInList(prev, option))} className="hidden" />
                        <div className="check-box-custom mr-2"><Check /></div>
                        <span className="font-bold leading-snug">{option}</span>
                      </label>
                    )
                  })}
                </div>
              </div>
            </div>
            {navButtons(false)}
          </div>

          {/* ================= STEP 4 ================= */}
          <div id="step-4" className={`form-step ${step === 4 ? 'active' : ''}`}>
            <div className="card-white rounded-3xl p-6 sm:p-10 mb-8 space-y-6">
              {sectionHeader(<Users className="w-5 h-5" aria-hidden="true" />, 'Driver Schedule (CDL & Non-CDL)', 'List all drivers who will operate commercial vehicles.')}
              <div className="space-y-4">
                <div className="space-y-4">
                  {drivers.map((driver, index) => (
                    <div key={driver.id} className="driver-item repeater-card bg-white border border-line space-y-3">
                      <div className="flex justify-between items-center pb-2 border-b border-line gap-2">
                        <span className="text-xs font-black text-ink uppercase tracking-wider">
                          <span className="px-2.5 py-0.5 rounded-md bg-ink text-white text-[11px] font-black">DRIVER #{index + 1}</span>
                        </span>
                        {drivers.length > 1 && (
                          <button type="button" onClick={() => setDrivers((prev) => prev.filter((d) => d.id !== driver.id))} className="text-danger-ink hover:text-danger-ink text-xs font-bold inline-flex items-center gap-1 underline transition-colors">
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_name_${driver.id}`}>Driver Full Name</label>
                          <input id={`driver_name_${driver.id}`} type="text" value={driver.name} onChange={(e) => updateDriver(driver.id, { name: e.target.value })} placeholder="Full Legal Name" className="light-field-input font-bold" autoComplete="off" />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_dob_${driver.id}`}>Date of Birth</label>
                          <input id={`driver_dob_${driver.id}`} type="date" value={driver.dob} onChange={(e) => updateDriver(driver.id, { dob: e.target.value })} className="light-field-input font-medium" />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_license_${driver.id}`}>License # &amp; State</label>
                          <input id={`driver_license_${driver.id}`} type="text" value={driver.license} onChange={(e) => updateDriver(driver.id, { license: e.target.value })} placeholder="License Number (State)" className="light-field-input font-medium" autoComplete="off" />
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_class_${driver.id}`}>License Class</label>
                          <select id={`driver_class_${driver.id}`} value={driver.cls} onChange={(e) => updateDriver(driver.id, { cls: e.target.value })} className="light-field-input font-medium">
                            <option value="Non-CDL / Standard Driver">Non-CDL (Vans &amp; Light Box Trucks)</option>
                            <option value="CDL Class A">CDL Class A (Semis / Heavy)</option>
                            <option value="CDL Class B">CDL Class B (Heavy Box)</option>
                          </select>
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_experience_${driver.id}`}>Driving Experience</label>
                          <select id={`driver_experience_${driver.id}`} value={driver.experience} onChange={(e) => updateDriver(driver.id, { experience: e.target.value })} className="light-field-input font-medium">
                            <option value="Less than 1 Year">Less than 1 Year</option>
                            <option value="1-3 Years">1-3 Years</option>
                            <option value="3-5 Years">3-5 Years</option>
                            <option value="5+ Years">5+ Years</option>
                          </select>
                        </div>
                        <div>
                          <label className="ins-label-sm" htmlFor={`driver_mvr_${driver.id}`}>MVR Violations (3-5 Yrs)</label>
                          <select id={`driver_mvr_${driver.id}`} value={driver.mvr} onChange={(e) => updateDriver(driver.id, { mvr: e.target.value })} className="light-field-input font-medium">
                            <option value="Clean MVR / No Violations">Clean MVR / No Violations</option>
                            <option value="1 Minor Violation">1 Minor Violation</option>
                            <option value="2+ Violations or Claims">2+ Violations or Claims</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button type="button" onClick={() => setDrivers((prev) => [...prev, makeDriver(nextId())])} className="inline-flex items-center gap-2 text-xs font-bold text-ink bg-white hover:bg-surface-pale border-2 border-line hover:border-ink px-4 py-2.5 rounded-xl transition-all shadow-sm">
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>+ Add Another Driver</span>
                </button>
              </div>
            </div>
            {navButtons(false)}
          </div>

          {/* ================= STEP 5 ================= */}
          <div id="step-5" className={`form-step ${step === 5 ? 'active' : ''}`}>
            <div className="card-white rounded-3xl p-6 sm:p-10 mb-8 space-y-6">
              {sectionHeader(<Shield className="w-5 h-5" aria-hidden="true" />, 'Coverage Limits & Market Endorsements', 'Configure requested policy limits and optional specialized endorsements.')}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                <div>
                  <FieldLabel htmlFor="commodity">Primary Commodity Hauled</FieldLabel>
                  <input id="commodity" type="text" value={commodity} onChange={(e) => setCommodity(e.target.value)} placeholder="e.g. General Freight, Parcel, Auto" className="light-field-input font-bold" autoComplete="off" />
                </div>
                <div>
                  <FieldLabel htmlFor="operating_radius">Operating Radius</FieldLabel>
                  <select id="operating_radius" value={operatingRadius} onChange={(e) => setOperatingRadius(e.target.value)} className="light-field-input font-bold">
                    <option value="Local (Under 100 Miles)">Local (Under 100 Miles)</option>
                    <option value="Regional (100–500 Miles)">Regional (100–500 Miles)</option>
                    <option value="Long Haul OTR (500+ Miles)">Long Haul OTR (500+ Miles)</option>
                  </select>
                </div>
                <div>
                  <FieldLabel htmlFor="hazmat">Placarded Hazmat?</FieldLabel>
                  <select id="hazmat" value={hazmat} onChange={(e) => setHazmat(e.target.value)} className="light-field-input font-bold">
                    <option value="No Hazmat">No Hazmat</option>
                    <option value="Yes - Placarded Hazmat">Yes - Placarded Hazmat ($1M-$5M req.)</option>
                  </select>
                </div>
              </div>

              {/* Broker Freight Standards Guidance Box */}
              <div className="p-5 rounded-2xl border-2 border-line bg-surface-pale space-y-3">
                <div className="flex items-center gap-2 border-b border-line pb-2">
                  <Info className="w-4 h-4 text-ink" aria-hidden="true" />
                  <h5 className="text-xs font-bold text-ink uppercase tracking-wide">Broker Freight Standards (Cargo Vans, Box Trucks &amp; Semis)</h5>
                </div>
                <p className="text-xs text-body leading-relaxed">
                  💡 <strong>Market Note:</strong> While non-broker or local express loads for Cargo Vans or Box Trucks can operate on lower limits ($25k–$50k Cargo), over 95% of freight brokers &amp; shippers require <strong>$100,000 Cargo &amp; $1,000,000 Auto Liability</strong> to book loads on load boards (DAT, Truckstop).
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="ins-label" htmlFor="liability_limit">Commercial Auto Liability Limit</label>
                    <select id="liability_limit" value={liabilityLimit} onChange={(e) => setLiabilityLimit(e.target.value)} className="light-field-input font-bold">
                      <option value="$300,000">$300,000 (Local Express / Non-Broker Vans)</option>
                      <option value="$500,000">$500,000 (Medium Box Trucks)</option>
                      <option value="$750,000">$750,000 (FMCSA Minimum)</option>
                      <option value="$1,000,000">$1,000,000 (Broker Standard - Recommended for All Vans, Box Trucks &amp; Semis)</option>
                      <option value="$2,000,000">$2,000,000 (Hazmat / Oversize)</option>
                    </select>
                  </div>
                  <div>
                    <label className="ins-label" htmlFor="cargo_limit">Motor Truck Cargo Limit</label>
                    <select id="cargo_limit" value={cargoLimit} onChange={(e) => setCargoLimit(e.target.value)} className="light-field-input font-bold">
                      <option value="$25,000">$25,000 (Non-Broker / Local Vans)</option>
                      <option value="$50,000">$50,000 (Light Delivery / Local Box)</option>
                      <option value="$100,000">$100,000 (Industry Standard - Recommended for Cargo Vans, Box Trucks &amp; Semis to Book Freight)</option>
                      <option value="$150,000">$150,000 (Reefer Loads)</option>
                      <option value="$250,000">$250,000 (High-Value Freight)</option>
                      <option value="$300,000+">$300,000+ (Auto Transport / Specialized)</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Specialized Commercial Policy Endorsements */}
              <div className="p-5 rounded-2xl border border-line bg-surface-pale space-y-3">
                <h5 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
                  <FilePlus2 className="w-4 h-4 text-ink" aria-hidden="true" />
                  <span>Specialized Commercial Policy Endorsements</span>
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {ENDORSEMENT_OPTIONS.map((option) => {
                    const checked = endorsements.includes(option)
                    return (
                      <label key={option} className={`option-tile p-3 ${checked ? 'checked' : ''}`}>
                        <input type="checkbox" checked={checked} onChange={() => setEndorsements((prev) => toggleInList(prev, option))} className="hidden" />
                        <div className="check-box-custom mr-2"><Check /></div>
                        <span className="font-bold leading-snug">{option}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* File Drop Zone */}
              <div className="space-y-2">
                <span className="ins-label">Attach Loss Runs, Dec Pages, or Schedules (Optional)</span>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInput.current?.click()}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInput.current?.click() }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={onDrop}
                  className="file-drop-zone p-6 rounded-2xl text-center bg-surface-pale border-2 border-dashed border-line hover:border-ink transition-all cursor-pointer"
                >
                  <UploadCloud className="w-8 h-8 text-body mx-auto mb-2" aria-hidden="true" />
                  <p className="text-xs font-bold text-ink">Click or drag current insurance documents</p>
                  <p className="text-[10px] text-body mt-1 font-medium">PDF, PNG, JPG up to 6MB each (9MB total)</p>
                  <input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg" multiple className="hidden" onChange={(e: ChangeEvent<HTMLInputElement>) => addFiles(e.target.files)} />
                </div>
                {fileError && <p className="text-xs font-semibold text-danger-ink">{fileError}</p>}
                {documents.length > 0 && (
                  <div className="text-xs text-ink font-semibold space-y-1">
                    {documents.map((file) => (
                      <div key={`${file.name}-${file.size}`} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-white px-3 py-1.5">
                        <span className="truncate">✓ Attached: {file.name}</span>
                        <button type="button" onClick={() => setDocuments((prev) => prev.filter((f) => f !== file))} className="text-danger-ink hover:text-danger-ink font-bold text-[11px] uppercase">Remove</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Primary Contact (Email is the ONLY required field) */}
              <div className="p-5 rounded-2xl border-2 border-line bg-surface-pale/70 space-y-4">
                <div className="flex items-center justify-between border-b border-line pb-2 gap-2 flex-wrap">
                  <h5 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-ink" aria-hidden="true" />
                    <span>Primary Underwriting Contact</span>
                  </h5>
                  <span className="text-[10px] text-ink font-bold uppercase tracking-wider bg-white border border-line px-2.5 py-0.5 rounded-full">Only Email Required</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <FieldLabel htmlFor="contact_name">Primary Contact Name</FieldLabel>
                    <input id="contact_name" type="text" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="John Doe" className="light-field-input font-medium" autoComplete="name" />
                  </div>
                  <div>
                    <FieldLabel htmlFor="contact_phone">Phone Number</FieldLabel>
                    <input id="contact_phone" type="tel" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="(555) 000-0000" className="light-field-input font-medium" autoComplete="tel" />
                  </div>
                  <div>
                    <FieldLabel htmlFor="contact_email" required>Email Address</FieldLabel>
                    <input id="contact_email" type="email" required value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="john@carrier.com" className="light-field-input font-bold border-line-strong" autoComplete="email" />
                  </div>
                </div>
              </div>

              {/* Applicant Consent & Screening Agreement */}
              <div className="bg-surface-pale border border-line p-5 rounded-2xl space-y-3 text-xs text-ink">
                <h5 className="font-bold text-ink uppercase tracking-wider flex items-center gap-2 mb-2">
                  <ShieldCheck className="w-4 h-4 text-ink" aria-hidden="true" />
                  <span>Applicant Consent &amp; Screening Agreement</span>
                </h5>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" checked={consentAccuracy} onChange={(e) => setConsentAccuracy(e.target.checked)} className="mt-1 h-4 w-4 rounded border-line-strong accent-black" />
                  <span className="leading-relaxed"><strong className="text-ink">Accuracy Certification:</strong> All provided business, driver, and vehicle information is true and complete.</span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" checked={consentFmcsa} onChange={(e) => setConsentFmcsa(e.target.checked)} className="mt-1 h-4 w-4 rounded border-line-strong accent-black" />
                  <span className="leading-relaxed"><strong className="text-ink">MVR &amp; FMCSA Verification:</strong> Authorizes the company to verify USDOT history and Motor Vehicle Records (MVR).</span>
                </label>
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" checked={consentCommunication} onChange={(e) => setConsentCommunication(e.target.checked)} className="mt-1 h-4 w-4 rounded border-line-strong accent-black" />
                  <span className="leading-relaxed"><strong className="text-ink">Communication Consent:</strong> Agree to receive phone calls, emails, and SMS regarding this quote request.</span>
                </label>
              </div>

              {/* Electronic Signature */}
              <div className="p-5 rounded-2xl border-2 border-line bg-surface-pale/70 space-y-4">
                <h5 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
                  <PenTool className="w-4 h-4 text-ink" aria-hidden="true" />
                  <span>Execution &amp; Digital Signatures</span>
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                  <div>
                    <label className="ins-label flex items-center gap-2" htmlFor="signature"><PenLine className="w-4 h-4 text-ink" aria-hidden="true" /> Authorized Signature</label>
                    <input id="signature" type="text" value={signature} onChange={(e) => setSignature(e.target.value)} placeholder="Type Full Name to Sign" className="light-field-input signature-field text-ink" autoComplete="off" />
                  </div>
                  <div>
                    <label className="ins-label flex items-center gap-2" htmlFor="print_name"><Type className="w-4 h-4 text-ink" aria-hidden="true" /> Print Legal Name</label>
                    <input id="print_name" type="text" value={printName} onChange={(e) => setPrintName(e.target.value)} placeholder="Full Legal Name" className="light-field-input font-bold" autoComplete="off" />
                  </div>
                  <div>
                    <label className="ins-label flex items-center gap-2" htmlFor="signature_date"><Calendar className="w-4 h-4 text-ink" aria-hidden="true" /> Execution Date</label>
                    <input id="signature_date" type="text" readOnly value={US_DATE_SHORT} className="light-field-input text-center font-bold text-ink tracking-wide bg-surface-pale" />
                  </div>
                </div>
              </div>
            </div>

            {submitError && (
              <div role="alert" className="mb-4 rounded-2xl border border-danger-line bg-danger-soft px-5 py-3 text-[13px] font-semibold text-danger-ink">
                {submitError}
              </div>
            )}
            {navButtons(true)}
          </div>
        </form>

        {/* Dedicated Agreement Footer */}
        <footer className="mt-12 text-center text-xs text-body pb-8 border-t border-line pt-6">
          © 2026. All rights reserved. Commercial Transportation Broker • {COMPANY_MC} • USDOT {COMPANY_USDOT} • {COMPANY_ADDRESS} • {COMPANY_PHONE_PRIMARY}
        </footer>
      </main>
    </div>
  )
}
