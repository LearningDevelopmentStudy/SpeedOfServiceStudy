import type { MeasureDefinition, MeasureKey } from '../types/measurement';

export const MEASURES: MeasureDefinition[] = [
  {
    key: 'ATC_ACK',
    order: 1,
    code: 'ATC',
    name: 'Acknowledging the Customer',
    shortName: 'ATC · Acknowledge',
    stageGroup: 'Arrival & Seating',
    startPoint: 'Guest steps near the podium.',
    stopPoint: 'Receptionist greets the guest.',
    methodType: 'reflex_tap',
    methodTitle: 'Press-and-Hold / Instant Tap Reflex Timer',
    methodSummary:
      'Single-gesture reflex pad (hold or spacebar) capturing sub-second podium greeting delays without form friction.',
    whyDifferent:
      'Acknowledgment happens in just a few seconds. Filling out fields before starting introduces observer lag larger than the metric itself, so a zero-friction hold-and-release or single-tap trigger is essential.',
    bestPracticeTip:
      'Hold the reflex pad (or Spacebar) the instant the guest crosses the podium threshold and release the moment the receptionist makes eye contact and greets them. Chain directly into ATC Attending.',
    supportsConcurrent: false,
    nextChainKey: 'ATC_ATT',
    categoryLabelPrompt: 'Entrance Zone',
    categoryPresets: ['Main Podium', 'Patio Entry', 'VIP Host Desk', 'Queue Line'],
  },
  {
    key: 'ATC_ATT',
    order: 2,
    code: 'ATC',
    name: 'Attending the Customer',
    shortName: 'ATC · Attending',
    stageGroup: 'Arrival & Seating',
    startPoint: 'Receptionist greets the guest.',
    stopPoint: 'Guest is endorsed to the server and handed the bill-out form.',
    methodType: 'handoff_checklist',
    methodTitle: 'Two-Gate Handoff & Bill-Out Form Timer',
    methodSummary:
      'Stopwatch paired with two completion gates verifying both server endorsement and bill-out form handoff.',
    whyDifferent:
      'This measure has a compound stop condition (both server endorsement AND handing the bill-out form). A dual-gate checklist ensures auditors do not stop the clock prematurely when only one step finishes.',
    bestPracticeTip:
      'Chain straight from ATC Acknowledging so the greeting timestamp matches seamlessly. Check both gates as each occurs to stamp split intervals.',
    supportsConcurrent: false,
    nextChainKey: 'SET',
    categoryLabelPrompt: 'Party Size',
    categoryPresets: ['1-2 Guests', '3-4 Guests', '5-6 Guests', '7+ Group'],
    checkpointLabels: ['Server Endorsed', 'Bill-Out Form Handed'],
  },
  {
    key: 'SET',
    order: 3,
    code: 'SET',
    name: 'Server Endorsement Time',
    shortName: 'SET · Endorsement',
    stageGroup: 'Arrival & Seating',
    startPoint: 'Guest is greeted by the host or the first staff member.',
    stopPoint: 'The assigned server takes over the guest.',
    methodType: 'staff_relay',
    methodTitle: 'Host-to-Server Baton Relay Timer',
    methodSummary:
      'Tracks interpersonal handoff latency between the greeting staff member and the assigned section server.',
    whyDifferent:
      'Endorsement bottlenecks are driven by staff handoff gaps across floor zones. Capturing both the originating host and receiving server pinpoints which sections drop the baton during peak rush.',
    bestPracticeTip:
      'Log the host and receiving server names or station IDs while the clock runs so shift reports reveal section-specific coverage gaps.',
    supportsConcurrent: false,
    nextChainKey: 'IST',
    categoryLabelPrompt: 'Floor Section',
    categoryPresets: ['Section A', 'Section B', 'Patio', 'Private Room'],
  },
  {
    key: 'IST',
    order: 4,
    code: 'IST',
    name: 'Initial Service Time',
    shortName: 'IST · Initial Service',
    stageGroup: 'Arrival & Seating',
    startPoint: 'Guest is seated and a server is assigned.',
    stopPoint: 'Server is at the table with the welcome, menu and water.',
    methodType: 'milestone_laps',
    methodTitle: '3-Touchpoint Split Lap Timer',
    methodSummary:
      'Records individual split laps for Welcome, Menu, and Water, marking exact delivery intervals for each.',
    whyDifferent:
      'Servers frequently deliver menus first and forget water for several minutes. Capturing split lap timestamps for each of the 3 deliverables exposes which touchpoint takes the longest.',
    bestPracticeTip:
      'Start as soon as guests sit and a server is assigned. Tap Welcome, Menu, and Water as each reaches the table — the third tap marks full initial service completion.',
    supportsConcurrent: false,
    nextChainKey: 'OPT',
    categoryLabelPrompt: 'Seating Type',
    categoryPresets: ['Walk-In', 'Reservation', 'VIP Guest', 'High-Chair / Family'],
    checkpointLabels: ['Welcome Greeting', 'Menu Presented', 'Water Served'],
  },
  {
    key: 'OPT',
    order: 5,
    code: 'OPT',
    name: 'Order Punching Time',
    shortName: 'OPT · Order Punch',
    stageGroup: 'Order & Kitchen',
    startPoint: 'Guest hands over the initial order or menu.',
    stopPoint: 'Order is successfully punched and the ticket is printed in the kitchen.',
    methodType: 'pos_split',
    methodTitle: 'POS-to-Ticket Split Timer',
    methodSummary:
      'Splits floor-to-POS walking/queuing lag from actual POS entry and kitchen printer output time.',
    whyDifferent:
      'Long OPT times come from two distinct root causes: servers holding tickets on the floor vs. congested POS terminals. A midpoint "At POS Terminal" split separates human delay from hardware bottlenecks.',
    bestPracticeTip:
      'Tap "At POS" when the server begins keying the order, then stop the instant the kitchen chit prints. Enter the Ticket # to chain directly into Kitchen Prep (OPR).',
    supportsConcurrent: false,
    nextChainKey: 'OPR',
    categoryLabelPrompt: 'POS Terminal',
    categoryPresets: ['POS-1 Main', 'POS-2 Bar', 'Handheld Tablet', 'POS-3 Patio'],
    checkpointLabels: ['Arrived at POS', 'Ticket Printed in Kitchen'],
  },
  {
    key: 'OPR',
    order: 6,
    code: 'OPR',
    name: 'Order Preparation Time',
    shortName: 'OPR · Kitchen Prep',
    stageGroup: 'Order & Kitchen',
    startPoint: 'Ticket arrives in the kitchen.',
    stopPoint: 'Order is complete and ready for dispatch from the kitchen.',
    methodType: 'kitchen_queue',
    methodTitle: 'Multi-Ticket Parallel Kitchen Queue Board',
    methodSummary:
      'Runs multiple concurrent ticket timers simultaneously, sorted longest-waiting first.',
    whyDifferent:
      'A single stopwatch cannot measure a kitchen firing 10+ tickets in parallel. A concurrent queue board tracks every active ticket by Ticket #, Table, and Course simultaneously without losing any timing.',
    bestPracticeTip:
      'Add each ticket as it prints on the pass. When the expo calls "Order up!", click "Ready → Start FST" to record OPR and immediately start Food Dispatch.',
    supportsConcurrent: true,
    nextChainKey: 'FST',
    categoryLabelPrompt: 'Kitchen Course / Station',
    categoryPresets: ['Starters / Cold', 'Main Entrees', 'Grill / Hot Line', 'Bar / Drinks', 'Desserts'],
  },
  {
    key: 'FST',
    order: 7,
    code: 'FST',
    name: 'Food Dispatch Time',
    shortName: 'FST · Food Dispatch',
    stageGroup: 'Order & Kitchen',
    startPoint: 'Order is dispatched from the kitchen.',
    stopPoint: 'Order arrives at the customer\'s table.',
    methodType: 'runner_dispatch',
    methodTitle: 'Pass-to-Table Food Runner Dispatch Board',
    methodSummary:
      'Multi-run dispatch board tracking concurrent pass-to-table food deliveries simultaneously.',
    whyDifferent:
      'Multiple runners dispatch dishes concurrently across dining zones. Tracking concurrent runs by runner, table, and course highlights pass-to-table transit bottlenecks.',
    bestPracticeTip:
      'Start the moment the runner picks up from the pass (or chain directly from OPR) and stop the second plates touch the guest table.',
    supportsConcurrent: true,
    categoryLabelPrompt: 'Dispatch Course',
    categoryPresets: ['Hot Mains', 'Appetizers', 'Beverages', 'Desserts', 'Full Tray'],
  },
  {
    key: 'SRT',
    order: 8,
    code: 'SRT',
    name: 'Service Response Time',
    shortName: 'SRT · Service Response',
    stageGroup: 'Table Service',
    startPoint: 'Guest raises a hand or asks for assistance.',
    stopPoint: 'Guest\'s concern is resolved.',
    methodType: 'call_queue',
    methodTitle: 'Concurrent Table Call-Bell & Resolution Queue',
    methodSummary:
      'Logs multiple simultaneous table requests with 1-tap concern tags until each guest\'s concern is resolved.',
    whyDifferent:
      'Guest requests happen unpredictably and often overlap across tables. A live call-bell queue lets an auditor immediately stamp each raised hand with its request category and close them in any order.',
    bestPracticeTip:
      'Tap the request type + table immediately when a guest signals, and only tap "Concern Resolved" once the guest actually receives what they asked for.',
    supportsConcurrent: true,
    categoryLabelPrompt: 'Guest Request Category',
    categoryPresets: ['Drink Refill', 'Extra Utensils', 'Condiments', 'Order Follow-Up', 'Service Issue', 'Other Request'],
  },
  {
    key: 'CBT',
    order: 9,
    code: 'CBT',
    name: 'Customer Bill-Out Time',
    shortName: 'CBT · Bill-Out',
    stageGroup: 'Closing & Turn',
    startPoint: 'Guest asks for the bill.',
    stopPoint: 'Bill is handed to the guest.',
    methodType: 'bill_checkpoint',
    methodTitle: 'Bill-Out Checkpoint Timer',
    methodSummary:
      'Measures bill request to delivery with a midpoint "Receipt Printed" checkpoint and payment/discount tag.',
    whyDifferent:
      'Bill-out delays spike on split checks, card terminals, and discount verifications. Tagging payment type plus stamping cashier print time isolates cashier delays from server walk-back time.',
    bestPracticeTip:
      'Tag the bill type (Cash, Card, Split, Discount) while running, stamp "Receipt Printed" at the cashier, and stop the instant the folder reaches the guest.',
    supportsConcurrent: false,
    nextChainKey: 'TCT',
    categoryLabelPrompt: 'Bill / Payment Type',
    categoryPresets: ['Cash', 'Card / Tap', 'Split Check', 'Senior / PWD Discount', 'E-Wallet / QR'],
    checkpointLabels: ['Receipt Printed at Cashier', 'Bill Handed to Guest'],
  },
  {
    key: 'TCT',
    order: 10,
    code: 'TCT',
    name: 'Table Clean-Up Time',
    shortName: 'TCT · Table Clean-Up',
    stageGroup: 'Closing & Turn',
    startPoint: 'Customer leaves the table.',
    stopPoint: 'Table is spotless, clean and ready for the next guest.',
    methodType: 'table_turn',
    methodTitle: 'Interactive Floor Table-Turn & Readiness Grid',
    methodSummary:
      'Tap any vacated table on a live grid to time bussing, sanitizing, and resetting across multiple tables at once.',
    whyDifferent:
      'Tables turn in waves after lunch and dinner rushes, and "clean" requires 3 visual standards (cleared, sanitized/spotless, reset). A visual table grid lets supervisors time several turnovers concurrently.',
    bestPracticeTip:
      'Tap a table tile the moment the last guest stands up. Check off Cleared, Sanitized, and Reset before stopping to guarantee spotless readiness.',
    supportsConcurrent: true,
    categoryLabelPrompt: 'Table Size',
    categoryPresets: ['2-Top', '4-Top', '6-Top Booth', '8+ Banquet'],
    checkpointLabels: ['Cleared & Bussed', 'Sanitized & Spotless', 'Reset for Next Guest'],
  },
];

export const MEASURE_MAP: Record<MeasureKey, MeasureDefinition> = MEASURES.reduce(
  (acc, m) => {
    acc[m.key] = m;
    return acc;
  },
  {} as Record<MeasureKey, MeasureDefinition>
);

export const STAGE_GROUPS = [
  'Arrival & Seating',
  'Order & Kitchen',
  'Table Service',
  'Closing & Turn',
] as const;

export const FLOOR_TABLES = [
  'T1', 'T2', 'T3', 'T4', 'T5', 'T6',
  'T7', 'T8', 'T9', 'T10', 'T11', 'T12',
];

export const BRANCHES = [
  'BANAWE',
  'BF HOMES',
  'NU MOA',
  'HOLY SPIRIT',
  'HEMADY',
  'PASEO CENTER',
  'FAME MALL',
  'SM EAST ORTIGAS',
  'SM MARILAO',
  'SM MARIKINA',
  'SM FAIRVIEW',
  'STA ROSA',
  'SMDC TAGAYTAY',
  'SM SUCAT',
  'GIL FERNANDO',
  'ORTIGAS CENTER',
  'EASTWOOD CITY',
  'SM CLARK',
  'SM NORTH EDSA',
  'PROMENADE',
] as const;

export type BranchName = (typeof BRANCHES)[number];

