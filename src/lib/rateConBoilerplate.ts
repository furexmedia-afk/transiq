import { COMPANY_ADDRESS, COMPANY_EMAIL, COMPANY_PHONE, legalName } from '@/config/company'

/**
 * Static legal boilerplate printed on the Rate Confirmation PDF and shown in
 * the Rate Con form. Transcribed VERBATIM from the canonical sample Rate
 * Confirmation PDF (UWE-RateConfirmation-3928289, PRO # 3928289, generated
 * 2026-11-30), word-for-word including its typos — same source as the
 * document_templates seed in supabase/migrations/20261201020000_ratecons.sql.
 * If any wording here ever changes, the DB template must be versioned to match.
 */
export const PAYMENT_OPTIONS_BLOCK = {
  intro: [
    'Invoicing, document collection, and payment for all completed loads will be handled electronically using Epay Manager at www.epaymanager.com.',
    'Using this system, an electronic invoice will be created within 24 hours after delivery and made available for your review in the Epay portal. Each invoice allows carriers to upload PODs, submit supporting documents, and manage disputes. All payments will be made in U.S. Dollars unless approved in writing by the Company in advance of the shipment.',
  ],
  sections: [
    {
      heading: 'ACH DIRECT DEPOSIT',
      body: "Payment will be deposited directly into the carrier’s bank account within 12–24 hours after receipt and approval of all required and legible paperwork.",
    },
    {
      heading: 'CHECK PAYMENT',
      body: "Payment will be issued by check after receipt and approval of all required and legible paperwork and mailed to the carrier’s registered address.",
    },
    {
      heading: 'STANDARD CONTRACTUAL PAY',
      body: 'Payment will be made in accordance with contractual pay terms if selected.',
    },
    {
      heading: 'PAPERWORK REQUIREMENTS',
      body: 'All required paperwork must be submitted through the Epay Manager portal within 10 days of delivery to avoid payment delays. Required documents include, but are not limited to:\n\nSigned POD\nBOL\nPacking slips\nLumper receipts (if applicable)\n\nPlease log in to Epay to submit all supporting documents:\nEpay Manager: www.epaymanager.com',
    },
  ],
} as const

export const TERMS_AND_CONDITIONS = `Master Motor Carrier Agreement Supplement and Carrier Load Confirmation Conditions

THIS LOAD CONFIRMATION IS SUBJECT TO THE CONDITIONS OF THE MASTER MOTOR CARRIER AGREEMENT PREVIOUSLY EXECUTED BETWEEN OUR COMPANIES AND THIS ESTABLISHES A SUPPLEMENT TO THE TERMS OF THAT AGREEMENT. WE AGREE TO PAY THE RATES AND CHARGES SHOWN AND NO DIFFERENT TARIFF, RATE, OR SCHEDULE OF RATES APPLIES. THIS LOAD CONFIRMATION IS INCLUSIVE OF ALL CHARGES UNLESS ORAL AND WRITTEN FAX/EMAIL OBJECTIONS ARE MADE TO ITS TERMS, WITHIN TWENTY FOUR (24) HOURS OF RECEIPT OR PRIOR TO WORK BEING INITIATED, WHICHEVER IS EARLIER.

Additional Terms:

1. Service and Rate Stipulation
This rate is reliant upon successful and on-time completion of all load terms as orally fixed or written on this supplement. Shipper may reduce the rate if carrier fails to complete any shipment terms and conditions. Shipper may reduce the rate if the load picks up or delivers after originally scheduled date and time. Carrier acknowledges that failure to complete any terms and conditions on this shipment may endanger or result in loss of future business opportunities with the Company and/or cancellation of the Master Motor Carrier Agreement. No pick up or delivery appointments will be made by the Company that directly violate hours of service regulations and any routing information given is for informational purposes only. By accepting this load, Carrier ensures that driver is able to complete the load within reasonable dispatch while remaining in compliance with hours of service regulations.

2. Seal Integrity, Food Safety & Temperature
Only authorized personnel can remove seals upon arrival to the destination site unless required by in-transit inspections by Law enforcement, DOT or other regulatory agencies. If a seal is broken in-transit, it must be communicated immediately to the broker. Failure by carrier to maintain seal integrity throughout the trip may result in a claim. Carrier also ensures that its driver has been properly trained and is able to comply with Food Safety and Seal Integrity procedures posted on our website: www./Foodsafety. If the shipper-issued Bill of Lading contains reefer temperature requirements that conflict with the temperature on this Rate Confirmation, the temperature requirements on the Bill of Lading shall control.

3. Accessorial Charges/OS&D
Accessorial charges including but not limited to loading/unloading, detention, and/or layover charges must be authorized and approved prior to or at time of occurrence. Carrier shall ensure the bill of lading is noted either when handling is required, or when detention occurs by providing times and signatures from the facility detention is occurring, that a lumper receipt is provided when a lumper is hired and/or that both are included as supporting documents with the Carrier’s invoice. the Company will not provide reimbursement of accessorial charges that were not pre-approved. All overage, shortage, and damage must be reported to the Company immediately, at time of occurrence, and noted on the bill of lading.

4. Exclusive Use of Trailer
Unless the Company provides written notice herein that this term does not apply to this shipment, Carrier’s motor vehicle equipment shall be dedicated to the Company’s exclusive use while transporting freight proposed by the Company pursuant to this Rate Confirmation and Carrier’s Master Motor Carrier Agreement with the Company Carrier’s violation of this exclusive use obligation shall result in Carrier’s surrendering its right to be paid for the transportation services intended by this Load Confirmation, not as penalty, but as liquidated damages.

5. Cargo Insurance Stipulation
Pursuant to the Company’s Master Motor Carrier Agreement, carrier will provide an amount of cargo insurance coverage sufficient to cover the loss or damage of any commodities and cargo carried. Carrier’s cargo insurance policy must not exclude coverage of any commodities or cargo carried on this order. Carrier’s cargo insurance policy should cover the full value of the cargo, and not limit cargo claims to any amount less than full retail value, if not listed on the Bill of Lading for this shipment. If carrier’s insurance policy includes a schedule of covered vehicles, carrier will not transport any cargo on this shipment using a vehicle that is not listed as a scheduled vehicle on carrier’s cargo insurance policy. All overage, shortage, and damage must be reported to the Company immediately, at time of occurrence, and noted on the bill of lading.

6. Weight Stipulation
All carriers are required to scale 45,000 lbs. regardless of weight stated on page of this rate agreement. Any carrier that cannot legally scale 45,000 lbs. is required to notify the Company at the time this rate agreement is received and before any truck has been dispatched. Failure to do so may result in loss of load and carrier will forfeit monetary damages against the Company resulted from neglect of carrier to report such occurrence. By carrier accepting load, they agree that their equipment can scale up to 45,000 lbs. and agreed upon rate is not adjusted for any variance unless over 45,000 lbs.

7. After Hours Contact Information
the Company offers 24/7 assistance for any problems or issues after regular business hours or over the weekends in all of our offices. Please call the number listed on the front page of the rate confirmation.

8. CARB Compliance
the Company requires that only CARB Compliant equipment be dispatched on California highways and railways. By accepting a load, you agree that vehicle being assigned to our load is fully compliant with CARB regulations and agree to take full responsibility for any and all fines, charges and fees associated with any failure to comply.

9. Driver Loaded Requirement
If BOL is marked Driver Count/Pieces at shipper, driver must confirm the correct amount was loaded BEFORE signing/leaving facility. Call a Representative of the Company if shipper will not recount or if there is an error. Customer will file claim if driver signs for incorrect number of cases shipped.`

export const SPECIAL_INSTRUCTIONS_DEFAULT =
  `***Driver must accept MacroPoint and track for the duration of this load. Any failure to do so will result in a minimum of a $250 fine, deducted from the settlement of this load. Any delivery date and time, other than what is listed on the Rate Agreement, will result in a minimum of a $200 fine, deducted from the settlement of the load. Repair receipts must accompany any breakdowns in transit or carrier will be fined $200 if delivery date and time on this Rate Agreement is not met. That fine will be deducted from the settlement of this shipment ...\n\n***THE BROKER MUST BE NOTIFIED 3 HOURS PRIOR TO DELIVERY APPOINTMENT IF THE DRIVER WILL BE LATE. ANY LATE OR MISSED DELIVERIES MAY RESULT IN LONG DWELL TIMES AND/OR LAYOVER(S) UNTIL NEXT AVAILABLE APPOINTMENT IS SCHEDULED.\n\n***CARRIER FORFEITS ANY ACCESSORIAL MONIES, FOR EXTENDED DWELL TIMES IF ORIGINALLY SCHEDULED APPOINTMENT IS NOT MET. ***\n\n***IN ORDER FOR DETENTION TO BE APPLICABLE, DRIVERS MUST CHECK IN/OUT ON THE TABLET AT ANY CHEWY FULFILLMENT CENTER. ...\n\n*** WOODEN LOAD BARS WILL NOT BE ACCEPTED AND MUST BE METAL LOAD BARS. **On-time dropped trailer shipments held 72 hours past their dated appointment will receive $50/day layover.\n\n***Driver must call for verbal dispatch\n\n**Drivers must accept Macropoint and leave on for the duration of the shipment. No accessorials will be approved if a carrier is not on Macropoint. ***Carrier must EMail ${COMPANY_EMAIL} within 1HR of detention.`

export const REMARKS_DEFAULT =
  `Please submit ALL pages of the POD with a receiver signature within 72 hours of delivery. ***CARRIERS MUST REPORT DETENTION 1 HOUR PRIOR TO OCCURANCE AND MUST SUBMIT LUMPER RECEIPT WITHIN 24-48 HOURS OF DELIVERY IF THERE IS ONE. FAILURE TO DO SO WILL RESULT IN NON-PAYMENT OF CHARGES.***\n\nFailure to notify the Company within 1HR of occurrence results in time starting 1 HR from time of EMail. Arrival and Departure times to be clearly written on BOL by shipper/receiver. Please EMail to ${COMPANY_EMAIL} within 24HRS for payment. Failure to email within 24HR of occurrence may result in non-approved charges.`

export const DISPATCH_NOTES_DEFAULT =
  'MacroPoint tracking required for duration of THIS SHIPMENT. PICK UP & DELIVERY INSTRUCTIONS: GO TO THE INBOUND CAGE AND THE TEAM WILL SEND YOU TO A NON-INVENTORY DOCK DOOR FOR LOADING.'

/** Fixed sender identity printed on every Rate Confirmation, from company.ts. */
export const RATECON_SENDER = {
  name: legalName,
  phone: COMPANY_PHONE,
  email: COMPANY_EMAIL,
  address: COMPANY_ADDRESS.toUpperCase(),
} as const

