const STATUS_STYLES = {
  Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Occupied: 'bg-sky-50 text-sky-700 border-sky-200',
  Unavailable: 'bg-red-50 text-red-700 border-red-200',
  'Under Maintenance': 'bg-amber-50 text-amber-800 border-amber-200',
  'Out of Service': 'bg-rose-50 text-rose-700 border-rose-200',
  Pending: 'bg-amber-50 text-amber-800 border-amber-200',
  Initiated: 'bg-amber-50 text-amber-800 border-amber-200',
  Confirmed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Checked In': 'bg-sky-50 text-sky-700 border-sky-200',
  'Checked Out': 'bg-stone-100 text-stone-700 border-stone-200',
  Cancelled: 'bg-red-50 text-red-700 border-red-200',
  Failed: 'bg-red-50 text-red-700 border-red-200',
  Refunded: 'bg-purple-50 text-purple-700 border-purple-200',
};

export default function StatusBadge({ status }) {
  const style = STATUS_STYLES[status] || 'bg-stone-100 text-stone-700 border-stone-200';
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${style}`}>
      {status}
    </span>
  );
}
