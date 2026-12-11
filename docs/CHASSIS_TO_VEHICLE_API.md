# RTO Sarthi · Chassis to Vehicle API

Get the vehicle number and full RC details of an Indian vehicle from its **chassis number** alone, as JSON.

## 1. Your API key

```
YOUR_API_KEY
```

> Keep this key secret. Call the API from your server, not from browser JavaScript or a mobile app.

## 2. Request

| | |
|---|---|
| Method | `GET` (or `POST`) |
| URL | `https://api.rtosarthi.com/api/v1/chassis-to-vehicle?chassis=ME3J3B5FMS2004994` |
| Header | `x-api-key: YOUR_API_KEY` |

| Parameter | Required | Description |
|---|---|---|
| `chassis` | Yes | Full chassis number (VIN), e.g. `ME3J3B5FMS2004994`. Spaces and dashes are fine. |
| `x-api-key` | Yes | Your API key (header). You can also send it as `&key=YOUR_API_KEY` in the URL. |

POST works too: same URL and header, JSON body:

```json
{ "chassis": "ME3J3B5FMS2004994" }
```

## 3. Success response (200)

```json
{
  "success": true,
  "message": "Vehicle details fetched successfully",
  "chassisNumber": "ME3J3B5FMS2004994",
  "vehicleNumber": "CG12AB1234",
  "data": {
    "REGN_NO": "CG12AB1234",
    "REGN_DT": "28-Nov-2025",
    "REGN_UPTO": "NA",
    "OWNER_NAME": "RAMESH KUMAR",
    "F_NAME": "SURESH KUMAR",
    "STATE_CD": "CG",
    "RTO_CD": "12",
    "MOBILE_NO": "98XXXXXX10",
    "CHASI_NO": "ME3J3B5FMS2004994",
    "ENG_NO": "J3A5FMS2014671",
    "MAKER_DESC": "ROYAL-ENFIELD (UNIT OF EICHER LTD)",
    "MAKER_MODEL": "BULLET 350",
    "BODY_TYPE_DESC": "SOLO WITH PILLION (MOTORCYCLE)",
    "FUEL_DESC": "PETROL(E20)",
    "COLOR": "BATTALION BLACK",
    "FIT_UPTO": "27-Nov-2040",
    "INSURANCE_UPTO": "NA",
    "STATUS": "ACTIVE",
    "REGISTERED_AT": "Korba DTO",
    "CURRENTADD_STATENAME": "Chhattisgarh",
    "VEHICLE_CLASS": "M-Cycle/Scooter",
    "VEHICLE_CATEGORY": "2WN",
    "SEATING_CAPACITY": "2",
    "OWNER_SERIAL_NO": "1",
    "LADEN_WEIGHT": "375",
    "CUBIC_CAPACITY": "349.34",
    "FUEL_NORMS": "BHARAT STAGE VI",
    "IS_COMMERCIAL": "FALSE",
    "...": "every other field, \"NA\" when there is no value"
  },
  "matches": [{ "...": "the same as data" }],
  "source": "rtosarthi_api1",
  "usage": { "limit": 500, "used": 21, "remaining": 479 }
}
```

Sample data. A field with no value is `"NA"`. Dates are `DD-Mon-YYYY`. Every value is a string.

- `vehicleNumber`: the vehicle number registered on this chassis
- `data`: the vehicle, in exactly the same fields as the RTO Sarthi Vehicle Info API
- `matches`: every vehicle found (almost always one; `data` is the first)
- `usage`: your key's calls: `limit` bought, `used`, `remaining`. Only successful calls use your limit.

## 4. Main fields in `data`

| Field | Meaning |
|---|---|
| `REGN_NO` | Vehicle number |
| `REGN_DT` / `REGN_UPTO` | Registration date / valid up to |
| `OWNER_NAME` / `F_NAME` | Registered owner / father's name |
| `MOBILE_NO` | Owner's mobile, where available |
| `STATE_CD` / `RTO_CD` / `REGISTERED_AT` | State code / RTO code / RTO name |
| `VEHICLE_CLASS` / `VEHICLE_CATEGORY` | Vehicle class / category (2WN, LMV, LGV…) |
| `MAKER_DESC` / `MAKER_MODEL` | Manufacturer / model |
| `BODY_TYPE_DESC` / `COLOR` | Body type / colour |
| `FUEL_DESC` / `FUEL_NORMS` | Fuel type / emission norms |
| `CHASI_NO` / `ENG_NO` | Chassis / engine number |
| `FIT_UPTO` | Fitness valid up to |
| `INSURANCE_COMP` / `INSURANCE_UPTO` | Insurance company / valid up to |
| `PUCC_UPTO` | PUC valid up to |
| `TAX_UPTO` | Tax valid up to |
| `FINANCER_DETAILS` | Financer (hypothecation) |
| `SEATING_CAPACITY` / `CUBIC_CAPACITY` | Seats / engine cc |
| `UNLADEN_WEIGHT` / `LADEN_WEIGHT` | Weights (kg) |
| `OWNER_SERIAL_NO` | Owner number (1 = first owner) |
| `STATUS` | RC status (ACTIVE…) |
| `IS_COMMERCIAL` | `TRUE` / `FALSE` |

## 5. Errors

On an error `success` is `false` and `message` says what went wrong. Errors never use up a call.

| Status | Meaning |
|---|---|
| 400 | Chassis number missing or invalid |
| 401 | API key missing or wrong |
| 403 | Limit used up (`limitExhausted: true`), key switched off, or not a Chassis to Vehicle key |
| 404 | No vehicle found for this chassis number |
| 502 | Service busy, try again |

```json
{ "success": false, "message": "No vehicle found for this chassis number. Please check the chassis number.", "chassisNumber": "ME3J3B5FMS2004994", "source": "rtosarthi_api1", "usage": { "limit": 500, "used": 21, "remaining": 479 } }
```

## 6. Examples

**cURL**

```bash
curl -H "x-api-key: YOUR_API_KEY" "https://api.rtosarthi.com/api/v1/chassis-to-vehicle?chassis=ME3J3B5FMS2004994"
```

**Node.js**

```js
const res = await fetch('https://api.rtosarthi.com/api/v1/chassis-to-vehicle?chassis=ME3J3B5FMS2004994', {
  headers: { 'x-api-key': 'YOUR_API_KEY' }
})
const body = await res.json()

if (body.success) console.log(body.vehicleNumber, body.data, body.usage.remaining)
else console.log(body.message)
```

**PHP**

```php
$ch = curl_init('https://api.rtosarthi.com/api/v1/chassis-to-vehicle?chassis=ME3J3B5FMS2004994');
curl_setopt_array($ch, [
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_HTTPHEADER => ['x-api-key: YOUR_API_KEY'],
  CURLOPT_TIMEOUT => 45,
]);
$body = json_decode(curl_exec($ch), true);
curl_close($ch);

echo $body['success'] ? $body['vehicleNumber'] : $body['message'];
```

**Python**

```python
import requests

res = requests.get(
    "https://api.rtosarthi.com/api/v1/chassis-to-vehicle",
    params={"chassis": "ME3J3B5FMS2004994"},
    headers={"x-api-key": "YOUR_API_KEY"},
    timeout=45,
)
body = res.json()
print(body["data"] if body["success"] else body["message"])
```

## 7. Tips

- Send the full chassis number exactly as on the RC or the vehicle's frame.
- Set a timeout of about 45 seconds. On a 502, wait a little and retry once.
- Save the response if you need the same vehicle again, instead of calling twice.
- Watch `usage.remaining` and recharge before it reaches 0.

To recharge or get a new key, contact RTO Sarthi on call or WhatsApp.
