import { useState } from 'react'
import { useSession } from '../session'
import { PUBLIC_API_URL, rupees } from '../api'
import { PRODUCTS } from '../snippets'
import CodeBlock from '../components/CodeBlock'
import CodeTabs from '../components/CodeTabs'
import { PageTitle, card } from '../components/ui'

const SAMPLE_DATA = {
  REGN_NO: 'CG04AB1234',
  REGN_DT: '15-Jun-2019',
  REGN_UPTO: '14-Jun-2034',
  OWNER_NAME: 'RAMESH KUMAR',
  F_NAME: 'SURESH KUMAR',
  STATE_CD: 'CG',
  RTO_CD: '04',
  PRESENT_ADDRESS: 'H NO 1, TEST NAGAR, RAIPUR, CHHATTISGARH 492001',
  MOBILE_NO: '98XXXXXX10',
  CHASI_NO: 'MA3EWDE1S00123456',
  ENG_NO: 'K12MN1234567',
  MAKER_DESC: 'MARUTI SUZUKI INDIA LTD',
  MAKER_MODEL: 'SWIFT VXI',
  BODY_TYPE_DESC: 'SALOON',
  FUEL_DESC: 'PETROL',
  COLOR: 'PEARL WHITE',
  FIT_UPTO: '14-Jun-2034',
  INSURANCE_COMP: 'ABC GENERAL INSURANCE CO LTD',
  INSURANCE_UPTO: '11-Jun-2027',
  PUCC_UPTO: '20-Jan-2027',
  TAX_UPTO: 'LTT',
  FINANCER_DETAILS: 'NA',
  REGISTERED_AT: 'RAIPUR RTO, CHHATTISGARH',
  STATUS: 'ACTIVE',
  VEHICLE_CLASS: 'Motor Car(LMV)',
  VEHICLE_CATEGORY: 'LMV',
  SEATING_CAPACITY: '5',
  CUBIC_CAPACITY: '1197',
  FUEL_NORMS: 'BHARAT STAGE IV',
  OWNER_SERIAL_NO: '1',
  IS_COMMERCIAL: 'FALSE',
  '...': 'every other field, "NA" when there is no value'
}

const FIELDS = [
  ['REGN_NO', 'Vehicle number'],
  ['REGN_DT / REGN_UPTO', 'Registration date / valid up to'],
  ['OWNER_NAME / F_NAME', "Registered owner / father's name"],
  ['MOBILE_NO', "Owner's mobile, where available"],
  ['PRESENT_ADDRESS / PERMANENT_ADDRESS', 'Addresses, where available'],
  ['STATE_CD / RTO_CD / REGISTERED_AT', 'State code / RTO code / RTO name'],
  ['VEHICLE_CLASS / VEHICLE_CATEGORY', 'Vehicle class / category (2WN, LMV, LGV…)'],
  ['MAKER_DESC / MAKER_MODEL', 'Manufacturer / model'],
  ['BODY_TYPE_DESC / COLOR', 'Body type / colour'],
  ['FUEL_DESC / FUEL_NORMS', 'Fuel / emission norms'],
  ['CHASI_NO / ENG_NO', 'Chassis / engine number'],
  ['FIT_UPTO', 'Fitness valid up to'],
  ['INSURANCE_COMP / INSURANCE_UPTO / POLICY_NO', 'Insurance company / valid up to / policy number'],
  ['PUCC_UPTO / PUCC_NO', 'PUC valid up to / number'],
  ['TAX_UPTO', 'Tax valid up to (LTT = life time tax)'],
  ['PERMIT_NO / PERMIT_VALID_UPTO', 'State permit number / valid up to (transport vehicles)'],
  ['RC_NP_NO / RC_NP_UPTO / RC_NP_ISSUED_BY', 'National Permit number / valid up to / issued by'],
  ['FINANCER_DETAILS', 'Financer (hypothecation)'],
  ['SEATING_CAPACITY / CUBIC_CAPACITY', 'Seats / engine cc'],
  ['UNLADEN_WEIGHT / LADEN_WEIGHT', 'Weights (kg)'],
  ['OWNER_SERIAL_NO', 'Owner number (1 = first owner)'],
  ['STATUS', 'RC status (ACTIVE…)'],
  ['IS_COMMERCIAL', 'TRUE / FALSE']
]

const ERRORS = [
  ['400', 'The number is missing or not valid', 'No'],
  ['401', 'API key missing or wrong', 'No'],
  ['402', 'Live key: balance lower than the rate (insufficientBalance: true)', 'No'],
  ['403', 'Key switched off, account blocked, live calls not enabled for this API, sandbox credits used up (limitExhausted: true), or a key of the other API', 'No'],
  ['404', 'No vehicle found', 'No'],
  ['502', 'Service busy: wait a little and retry once', 'No']
]

const Section = ({ id, title, children }) => (
  <section id={id} className={`${card} p-4 sm:p-5 mb-3`}>
    <h2 className='text-base font-bold text-gray-900 mb-3'>{title}</h2>
    {children}
  </section>
)

const th = 'px-3 py-2 text-[11px] font-semibold text-gray-500 uppercase tracking-wider text-left'
const td = 'px-3 py-2 text-xs align-top'

const Docs = () => {
  const { account } = useSession()
  const { keys, user } = account
  const [product, setProduct] = useState('rc')
  const [mode, setMode] = useState('sandbox')
  const p = PRODUCTS[product]
  const key = keys.find((k) => k.product === product && k.sandbox === (mode === 'sandbox'))
  const liveKey = keys.find((k) => k.product === product && !k.sandbox)
  const needsEngine = mode === 'live' && Boolean(liveKey?.needsEngine)
  const params = { [p.param]: p.example, ...(needsEngine ? { engine: 'K12MN1234567' } : {}) }

  const success = {
    success: true,
    message: 'Vehicle details fetched successfully',
    ...(product === 'chassis' ? { chassisNumber: p.example, vehicleNumber: 'CG04AB1234' } : { vehicleNumber: p.example }),
    data: product === 'chassis' ? { ...SAMPLE_DATA, CHASI_NO: p.example } : SAMPLE_DATA,
    ...(product === 'chassis' ? { matches: ['...every vehicle found, the first is data...'] } : {}),
    transactionId: 'TXN20261211143005A1B2C3',
    ...(mode === 'sandbox' ? { sandbox: true } : {}),
    source: mode === 'sandbox' ? 'rtosarthi_sandbox' : 'rtosarthi_api7',
    usage: mode === 'sandbox' ? { sandboxCredits: 49 } : { rate: user.rates[product] || 2, charge: user.rates[product] || 2, balance: 498 }
  }
  const failure = {
    success: false,
    insufficientBalance: true,
    message: 'Insufficient balance: this API costs ₹2 per call and your balance is ₹1. Please add balance to continue.',
    transactionId: 'TXN20261211143112D4E5F6',
    source: 'rtosarthi_api7',
    usage: { rate: 2, charge: 0, balance: 1 }
  }

  return (
    <div>
      <PageTitle title='API Docs' sub='Everything you need to call the RTO Sarthi vehicle APIs from your own software.' />

      <div className={`${card} p-3 mb-3 flex flex-wrap items-center gap-3 sticky top-16 z-20`}>
        <span className='text-xs font-semibold text-gray-600'>Show docs for</span>
        <div className='inline-flex rounded-lg border border-gray-300 overflow-hidden'>
          {Object.entries(PRODUCTS).map(([id, item]) => (
            <button key={id} type='button' onClick={() => setProduct(id)} className={`px-3 py-1.5 text-sm font-semibold cursor-pointer ${product === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>
              {item.name}
            </button>
          ))}
        </div>
        <div className='inline-flex rounded-lg border border-gray-300 overflow-hidden'>
          {['sandbox', 'live'].map((m) => (
            <button key={m} type='button' onClick={() => setMode(m)} className={`px-3 py-1.5 text-sm font-semibold capitalize cursor-pointer ${mode === m ? 'bg-gray-900 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}>
              {m} key
            </button>
          ))}
        </div>
        <span className='text-[11px] text-gray-400'>Examples use your own {mode} key{key ? '' : ' (you have none yet: YOUR_API_KEY)'}.</span>
      </div>

      <Section id='intro' title='1. Basics'>
        <ul className='text-sm text-gray-700 space-y-1.5 list-disc pl-5'>
          <li>
            Base URL: <code className='font-mono text-indigo-700'>{PUBLIC_API_URL}</code>
          </li>
          <li>
            Send your key in the <code className='font-mono'>x-api-key</code> header (or as <code className='font-mono'>key=</code> in the URL). Replies are JSON.
          </li>
          <li>
            <b>Sandbox keys</b> (<code className='font-mono'>rts_test_…</code>) answer with sample data, never a real lookup, and use one sandbox credit per call.
          </li>
          <li>
            <b>Live keys</b> look up the real vehicle. Each call that returns vehicle details takes your rate ({user.rates[product] ? `${rupees(user.rates[product])} for ${p.name}` : 'set by RTO Sarthi'}) from your
            balance. Not found and errors are free.
          </li>
          <li>Every reply has a <code className='font-mono'>transactionId</code>: quote it if you ever need help with a call. It is also on your API Calls page with the charge and the full response.</li>
          <li>Keep live keys secret: call the API from your server, not from browser JavaScript or a mobile app.</li>
        </ul>
      </Section>

      <Section id='request' title={`2. ${p.name} request`}>
        <CodeBlock code={`GET ${PUBLIC_API_URL}${p.path}?${new URLSearchParams(params)}\nx-api-key: ${key?.key || 'YOUR_API_KEY'}`} title='HTTP' />
        <table className='w-full mt-3'>
          <thead>
            <tr className='border-b border-gray-200'>
              {['Parameter', 'Required', 'Description'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            <tr>
              <td className={`${td} font-mono`}>{p.param}</td>
              <td className={td}>Yes</td>
              <td className={td}>
                {p.label}, e.g. <code className='font-mono'>{p.example}</code>. Spaces and dashes are fine.
              </td>
            </tr>
            {product === 'chassis' && (
              <tr>
                <td className={`${td} font-mono`}>engine</td>
                <td className={td}>{needsEngine ? 'Yes (your key)' : 'No'}</td>
                <td className={td}>Engine number of the same vehicle. Only needed when your live key says so on the API Keys page.</td>
              </tr>
            )}
            <tr>
              <td className={`${td} font-mono`}>x-api-key</td>
              <td className={td}>Yes</td>
              <td className={td}>Your API key (header)</td>
            </tr>
          </tbody>
        </table>
        <p className='text-xs text-gray-500 mt-2'>
          POST works too: same URL and header, JSON body <code className='font-mono'>{JSON.stringify(params)}</code>.
        </p>
      </Section>

      <Section id='code' title='3. Code examples'>
        <CodeTabs product={product} apiKey={key?.key} params={params} />
      </Section>

      <Section id='response' title='4. Success response (200)'>
        <CodeBlock code={JSON.stringify(success, null, 2)} title='JSON' maxHeight='max-h-[36rem]' />
        <ul className='text-sm text-gray-700 space-y-1.5 list-disc pl-5 mt-3'>
          <li>
            <code className='font-mono'>data</code>: the vehicle. A field with no value is <code className='font-mono'>&quot;NA&quot;</code>; dates are DD-Mon-YYYY; every value is a string.
          </li>
          {product === 'chassis' && (
            <li>
              <code className='font-mono'>vehicleNumber</code>: the vehicle registered on this chassis. <code className='font-mono'>matches</code>: every vehicle found (almost always one).
            </li>
          )}
          <li>
            <code className='font-mono'>transactionId</code>: this call&apos;s id.
          </li>
          <li>
            <code className='font-mono'>usage</code>:{' '}
            {mode === 'sandbox' ? (
              <>
                <code className='font-mono'>sandboxCredits</code> left.
              </>
            ) : (
              <>
                <code className='font-mono'>rate</code> per call, <code className='font-mono'>charge</code> taken for this call (0 when not charged) and your{' '}
                <code className='font-mono'>balance</code> after it.
              </>
            )}
          </li>
        </ul>
      </Section>

      <Section id='fields' title='5. Fields in data'>
        <table className='w-full'>
          <tbody className='divide-y divide-gray-100'>
            {FIELDS.map(([field, meaning]) => (
              <tr key={field}>
                <td className={`${td} font-mono text-gray-900 w-1/2`}>{field}</td>
                <td className={`${td} text-gray-600`}>{meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section id='errors' title='6. Errors'>
        <p className='text-sm text-gray-700 mb-2'>
          On an error <code className='font-mono'>success</code> is <code className='font-mono'>false</code> and <code className='font-mono'>message</code> says what went wrong. Errors are never charged.
        </p>
        <table className='w-full mb-3'>
          <thead>
            <tr className='border-b border-gray-200'>
              {['Status', 'Meaning', 'Charged'].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-100'>
            {ERRORS.map(([status, meaning, charged]) => (
              <tr key={status}>
                <td className={`${td} font-mono font-semibold`}>{status}</td>
                <td className={td}>{meaning}</td>
                <td className={td}>{charged}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <CodeBlock code={JSON.stringify(failure, null, 2)} title='402 example' />
      </Section>

      <Section id='sandbox' title='7. Sandbox test numbers'>
        <ul className='text-sm text-gray-700 space-y-1.5 list-disc pl-5'>
          <li>Any valid number returns the sample vehicle (with your number filled in) and uses 1 sandbox credit.</li>
          <li>
            Vehicle RC <code className='font-mono'>{PRODUCTS.rc.notFound}</code> and chassis <code className='font-mono'>{PRODUCTS.chassis.notFound}</code> return 404 &quot;not found&quot;; the credit is
            given back.
          </li>
          <li>Sandbox replies have <code className='font-mono'>&quot;sandbox&quot;: true</code> and <code className='font-mono'>source: &quot;rtosarthi_sandbox&quot;</code>.</li>
        </ul>
      </Section>

      <Section id='tips' title='8. Tips'>
        <ul className='text-sm text-gray-700 space-y-1.5 list-disc pl-5'>
          <li>Set a timeout of about 45 seconds. On a 502, wait a little and retry once.</li>
          <li>Save the response if you need the same vehicle again, instead of paying twice.</li>
          <li>
            Watch <code className='font-mono'>usage.balance</code> and add balance before it runs out.
          </li>
        </ul>
      </Section>
    </div>
  )
}

export default Docs
