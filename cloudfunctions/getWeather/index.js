const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

// 封装查询单个城市天气
function fetchWeather(city) {
  return new Promise((resolve, reject) => {
    https.get(`https://wttr.in/${city}?format=j1`, (res) => {
      let data = ''
      res.on('data', chunk => { data += chunk })
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          const current = parsed.current_condition[0]
          resolve({
            city: city,
            temp: current.temp_C,
            desc: current.weatherDesc[0].value,
            icon: getIcon(current.weatherCode)
          })
        } catch (e) {
          reject(e)
        }
      })
    }).on('error', reject)
  })
}

function getIcon(code) {
  const c = parseInt(code)
  if (c === 113) return '☀️'
  if (c === 116) return '⛅'
  if ([119, 122].includes(c)) return '☁️'
  if ([143, 248, 260].includes(c)) return '🌫️'
  if ([176, 182, 185, 200, 227, 230].includes(c)) return '🌧️'
  if ([179, 323, 326, 329, 332, 335, 338, 368, 371].includes(c)) return '❄️'
  if ([293, 296, 299, 302, 305, 308, 311, 314, 353, 356, 359].includes(c)) return '🌦️'
  if ([389, 392, 395].includes(c)) return '⛈️'
  return '🌤️'
}

exports.main = async (event, context) => {
  try {
    // 👇 接收前端传来的 myCity 和 homeCity
    const myCity = event.myCity || 'Melbourne'
    const homeCity = event.homeCity || 'Nanjing'

    const [myWeather, homeWeather] = await Promise.all([
      fetchWeather(myCity),
      fetchWeather(homeCity)
    ])
    
    return { 
      success: true, 
      my: myWeather, 
      home: homeWeather 
    }
  } catch (err) {
    return { success: false, error: err.message }
  }
}