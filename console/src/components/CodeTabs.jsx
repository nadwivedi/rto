import { useState } from 'react'
import CodeBlock from './CodeBlock'
import { LANGUAGES, snippet } from '../snippets'

// The same call in cURL / Node.js / PHP / Python
const CodeTabs = ({ product, apiKey, params }) => {
  const [lang, setLang] = useState('curl')
  return (
    <div>
      <div className='flex gap-1 mb-1.5'>
        {LANGUAGES.map((l) => (
          <button
            key={l.id}
            type='button'
            onClick={() => setLang(l.id)}
            className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${lang === l.id ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100'}`}
          >
            {l.label}
          </button>
        ))}
      </div>
      <CodeBlock code={snippet(lang, { product, key: apiKey, params })} title={LANGUAGES.find((l) => l.id === lang).label} />
    </div>
  )
}

export default CodeTabs
