// Fetch short-lived display URLs only after the cloud function verifies that
// each image's parent record belongs to one of the caller's families.
function getFamilyMediaUrls(records) {
  const safeRecords = (records || []).filter(item => item && item.type && item.id)
  if (!safeRecords.length) return Promise.resolve({})
  return wx.cloud.callFunction({
    name: 'getFamilyMedia',
    data: { records: safeRecords.slice(0, 100) }
  }).then(result => {
    const payload = result && result.result
    return payload && payload.success && payload.urls ? payload.urls : {}
  }).catch(error => {
    console.warn('读取家庭图片链接失败：', error)
    return {}
  })
}

function toDisplayImages(images, urls) {
  return (images || []).map(fileID => {
    if (typeof fileID !== 'string') return ''
    if (fileID.indexOf('cloud://') === 0) return urls[fileID] || ''
    return fileID
  }).filter(Boolean)
}

function toDisplayImage(image, urls) {
  if (!image || typeof image !== 'string') return ''
  if (image.indexOf('cloud://') === 0) return urls[image] || ''
  return image
}

module.exports = { getFamilyMediaUrls, toDisplayImages, toDisplayImage }
