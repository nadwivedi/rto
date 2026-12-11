import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

export const CopyButton = ({ text, label = 'Copy', dark = false }) => {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <button
      type='button'
      onClick={copy}
      className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
        dark ? 'text-gray-300 border-gray-600 hover:bg-gray-800' : 'text-gray-600 border-gray-300 hover:bg-gray-50'
      }`}
    >
      {copied ? <Check className='w-3.5 h-3.5 text-emerald-500' /> : <Copy className='w-3.5 h-3.5' />} {copied ? 'Copied' : label}
    </button>
  )
}

// Dark code / JSON box with a copy button
const CodeBlock = ({ code, title, maxHeight = 'max-h-[28rem]' }) => (
  <div className='rounded-lg bg-gray-900 overflow-hidden'>
    <div className='flex items-center justify-between px-3 py-1.5 border-b border-gray-700'>
      <span className='text-[11px] font-semibold text-gray-400'>{title || ''}</span>
      <CopyButton text={code} dark />
    </div>
    <pre className={`p-3 text-[12px] leading-relaxed text-gray-100 overflow-auto whitespace-pre ${maxHeight}`}>{code}</pre>
  </div>
)

export default CodeBlock
