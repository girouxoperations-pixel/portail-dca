interface Props {
  titre:     string
  subtitle?: string
  action?:   React.ReactNode
}

export default function PageHeader({ titre, subtitle, action }: Props) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em] text-gray-900">{titre}</h1>
        {subtitle && <p className="text-[14px] text-gray-500 mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}
