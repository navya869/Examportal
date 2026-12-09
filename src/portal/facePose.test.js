import assert from 'node:assert/strict'
import test from 'node:test'
import { getFacePose, isFaceTurned } from './facePose.js'

function makeLandmarks({ noseX = 0.5, noseY = 0.55 } = {}) {
  const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5, y: 0.5 }))
  landmarks[1] = { x: noseX, y: noseY }
  landmarks[10] = { x: 0.5, y: 0.2 }
  landmarks[33] = { x: 0.3, y: 0.4 }
  landmarks[152] = { x: 0.5, y: 0.8 }
  landmarks[263] = { x: 0.7, y: 0.4 }
  return landmarks
}

test('face pose is normalized against eye and face dimensions', () => {
  const pose = getFacePose(makeLandmarks())

  assert.ok(pose)
  assert.equal(pose.yaw, 0)
  assert.ok(Math.abs(pose.pitch - 0.25) < 0.0001)
})

test('face turns beyond the calibrated tolerances are flagged', () => {
  const baseline = getFacePose(makeLandmarks())
  const turned = getFacePose(makeLandmarks({ noseX: 0.58 }))

  assert.equal(isFaceTurned(baseline, baseline), false)
  assert.equal(isFaceTurned(turned, baseline), true)
})

test('invalid or degenerate landmarks do not trigger a face warning', () => {
  const landmarks = makeLandmarks()
  landmarks[33] = landmarks[263]

  assert.equal(getFacePose(landmarks), null)
  assert.equal(isFaceTurned(null, { yaw: 0, pitch: 0 }), false)
})
