import { PUBLIC_API_URL } from './api'

// The two APIs a console key can call
export const PRODUCTS = {
  rc: {
    name: 'Vehicle RC',
    path: '/api/v1/vehicle-info',
    param: 'vno',
    label: 'Vehicle number',
    example: 'CG04AB1234',
    placeholder: 'e.g. CG04AB1234',
    notFound: 'CG00NF0000'
  },
  chassis: {
    name: 'Chassis to Vehicle',
    path: '/api/v1/chassis-to-vehicle',
    param: 'chassis',
    label: 'Chassis number',
    example: 'MA3EWDE1S00123456',
    placeholder: 'e.g. MA3EWDE1S00123456',
    notFound: 'NOTFOUND00000'
  }
}

export const LANGUAGES = [
  { id: 'curl', label: 'cURL' },
  { id: 'node', label: 'Node.js' },
  { id: 'php', label: 'PHP' },
  { id: 'python', label: 'Python' }
]

// Ready-to-run code for one call. `params` is { vno } or { chassis[, engine] }.
export const snippet = (lang, { product, key, params }) => {
  const p = PRODUCTS[product]
  const query = new URLSearchParams(params).toString()
  const url = `${PUBLIC_API_URL}${p.path}?${query}`
  const k = key || 'YOUR_API_KEY'
  if (lang === 'node') {
    return `const res = await fetch('${url}', {
  headers: { 'x-api-key': '${k}' }
})
const body = await res.json()

if (body.success) console.log(body.transactionId, body.data, body.usage)
else console.log(res.status, body.message)`
  }
  if (lang === 'php') {
    return `<?php
$ch = curl_init('${url}');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ['x-api-key: ${k}'],
  CURLOPT_TIMEOUT => 45,
]);
$body = json_decode(curl_exec($ch), true);
curl_close($ch);

print_r($body['success'] ? $body['data'] : $body['message']);`
  }
  if (lang === 'python') {
    return `import requests

res = requests.get(
    "${PUBLIC_API_URL}${p.path}",
    params=${JSON.stringify(params).replace(/":"/g, '": "').replace(/","/g, '", "')},
    headers={"x-api-key": "${k}"},
    timeout=45,
)
body = res.json()
print(body["data"] if body["success"] else body["message"])`
  }
  return `curl -H "x-api-key: ${k}" \\
  "${url}"`
}
