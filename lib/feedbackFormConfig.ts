import type { SolutionChoice } from '@/services/feedback';

export const INDUSTRY_OPTIONS = [
  'E-commerce & D2C',
  'SaaS & Software',
  'Fintech / Lending / NBFC',
  'Education & EdTech',
  'Healthcare & Wellness',
  'Logistics & Supply Chain',
  'Travel & Hospitality',
  'Real Estate & Construction',
  'Manufacturing & Distribution',
  'Retail & Marketplace',
  'Media & Gaming',
  'Professional Services',
  'Other',
];

export const TENURE_OPTIONS = [
  'Evaluating / Onboarding',
  'Less than 3 months',
  '3–6 months',
  '6–12 months',
  '1–2 years',
  '2+ years',
];

export const PAIN_POINT_OPTIONS = [
  'Failed / declined transactions',
  'Settlement delays',
  'High MDR / transaction costs',
  'Manual reconciliation',
  'Managing multiple PG integrations',
  'Bank or PG downtime',
  'Refund handling',
  'Slow support / escalations',
  'KYC & compliance effort',
  'Lack of reports & visibility',
];

export const AREA_RATING_ITEMS = [
  { key: 'transaction_success_rate', label: 'Transaction success rate' },
  { key: 'settlement_speed', label: 'Settlement speed' },
  { key: 'ease_of_integration', label: 'Ease of integration' },
  { key: 'support_responsiveness', label: 'Support responsiveness' },
  { key: 'dashboard_reports', label: 'Dashboard & reports' },
  { key: 'value_for_money', label: 'Value for money' },
] as const;

export const FEATURE_OPTIONS = [
  'Smart routing across PGs',
  'Real-time reconciliation dashboard',
  'Bulk payouts via Excel upload',
  'Payment links & QR',
  'UPI AutoPay / recurring mandates',
  'Virtual accounts',
  'Instant failure alerts (WhatsApp/SMS)',
  'Better API docs & sandbox',
  'Success-rate analytics',
  'International payments',
  'Mobile app for approvals',
];

export interface SolutionItem {
  key: string;
  name: string;
  description: string;
}

export interface SolutionGroup {
  title: string;
  items: SolutionItem[];
}

export const SOLUTION_GROUPS: SolutionGroup[] = [
  {
    title: 'Collection suite',
    items: [
      {
        key: 'upi_pay_in',
        name: 'UPI pay-in',
        description: 'Collect via UPI intent, collect request and QR',
      },
      {
        key: 'payment_gateway',
        name: 'Payment gateway',
        description: 'Cards, net banking, wallets and UPI at checkout',
      },
      {
        key: 'payment_links',
        name: 'Payment links',
        description: 'Share a link by SMS, email or WhatsApp and get paid',
      },
      {
        key: 'dynamic_static_qr',
        name: 'Dynamic & static QR',
        description: 'QR codes for counters, invoices and deliveries',
      },
      {
        key: 'virtual_accounts',
        name: 'Virtual accounts',
        description: 'Unique account numbers per customer for auto-matched NEFT/RTGS/IMPS receipts',
      },
      {
        key: 'upi_autopay_enach',
        name: 'UPI AutoPay & eNACH',
        description: 'Recurring mandates for EMIs, subscriptions and premiums',
      },
    ],
  },
  {
    title: 'Payout suite',
    items: [
      {
        key: 'payouts',
        name: 'Payouts',
        description: 'Instant IMPS, NEFT, RTGS and UPI transfers by API',
      },
      {
        key: 'bulk_payouts',
        name: 'Bulk payouts',
        description: 'Pay vendors, staff or customers in bulk from a file upload',
      },
      {
        key: 'account_upi_verification',
        name: 'Account & UPI ID verification',
        description: 'Check beneficiary details before you pay',
      },
    ],
  },
  {
    title: 'Orchestration & control',
    items: [
      {
        key: 'payment_orchestration',
        name: 'Payment orchestration',
        description: 'Many payment gateways through one integration',
      },
      {
        key: 'smart_routing',
        name: 'Smart routing',
        description: 'Send each transaction to the gateway most likely to succeed',
      },
      {
        key: 'reconciliation_reports',
        name: 'Reconciliation & reports',
        description: 'Match collections, payouts and settlements in one dashboard',
      },
    ],
  },
];

export const SOLUTION_CHOICE_OPTIONS: { value: SolutionChoice; label: string }[] = [
  { value: 'using_now', label: 'Using now' },
  { value: 'interested', label: 'Interested' },
  { value: 'not_needed', label: 'Not needed' },
];
