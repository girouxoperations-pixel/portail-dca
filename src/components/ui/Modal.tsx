'use client'

interface Props {
  titre:      string
  onClose:    () => void
  children:   React.ReactNode
  maxWidth?:  string
  scrollable?: boolean
}

export default function Modal({
  titre, onClose, children, maxWidth = 'max-w-lg', scrollable = false,
}: Props) {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/30 backdrop-blur-[2px] p-4">
      <div
        className={`bg-white rounded-[20px] shadow-2xl w-full ${maxWidth}${scrollable ? ' max-h-[90vh] overflow-y-auto' : ''}`}
      >
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-[16px] font-semibold tracking-tight text-gray-900">{titre}</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center text-gray-400 hover:text-gray-900 hover:bg-black/[0.05] text-lg leading-none"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
