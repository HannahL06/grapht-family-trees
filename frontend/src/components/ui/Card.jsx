export default function Card({ className = '', ...props }) {
  return <div className={`rounded-2xl border border-rule bg-page p-8 shadow-card ${className}`} {...props} />
}
