const landmarksUsed = [1, 10, 33, 152, 263]

export function getFacePose(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length <= Math.max(...landmarksUsed)) return null

  const [nose, forehead, leftEye, chin, rightEye] = landmarksUsed.map((index) => landmarks[index])
  if ([nose, forehead, leftEye, chin, rightEye].some((point) => (
    !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
  ))) return null

  const eyeX = rightEye.x - leftEye.x
  const eyeY = rightEye.y - leftEye.y
  const eyeDistance = Math.hypot(eyeX, eyeY)
  if (eyeDistance < 0.01) return null

  const axisX = eyeX / eyeDistance
  const axisY = eyeY / eyeDistance
  const normalX = -axisY
  const normalY = axisX
  const centerX = (leftEye.x + rightEye.x) / 2
  const centerY = (leftEye.y + rightEye.y) / 2
  const noseX = nose.x - centerX
  const noseY = nose.y - centerY
  const faceHeight = Math.abs((chin.x - forehead.x) * normalX + (chin.y - forehead.y) * normalY)

  if (faceHeight < 0.02) return null

  return {
    yaw: (noseX * axisX + noseY * axisY) / eyeDistance,
    pitch: (noseX * normalX + noseY * normalY) / faceHeight,
  }
}

export function isFaceTurned(pose, baseline) {
  if (!pose || !baseline) return false
  return Math.abs(pose.yaw - baseline.yaw) > 0.18
    || Math.abs(pose.pitch - baseline.pitch) > 0.1
}
