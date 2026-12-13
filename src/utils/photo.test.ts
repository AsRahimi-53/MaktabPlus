import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeScaledDimensions,
  getInitials,
  isRenderablePhotoSrc,
  MAX_RAW_PHOTO_BYTES,
  validatePhotoFile,
} from './photo';

test('validatePhotoFile checks MIME type and file size ceiling', () => {
  assert.deepEqual(validatePhotoFile({ type: 'image/png', size: 1024 }), { valid: true });
  assert.deepEqual(validatePhotoFile({ type: 'image/jpeg', size: 500_000 }), { valid: true });
  assert.deepEqual(validatePhotoFile({ type: 'application/pdf', size: 1024 }), {
    valid: false,
    reason: 'invalid_type',
  });
  assert.deepEqual(validatePhotoFile({ type: 'image/png', size: MAX_RAW_PHOTO_BYTES + 1 }), {
    valid: false,
    reason: 'too_large',
  });
});

test('computeScaledDimensions preserves aspect ratio within max dimension', () => {
  assert.deepEqual(computeScaledDimensions(120, 120, 240), { width: 120, height: 120 });
  assert.deepEqual(computeScaledDimensions(960, 480, 240), { width: 240, height: 120 });
  assert.deepEqual(computeScaledDimensions(300, 600, 240), { width: 120, height: 240 });
});

test('getInitials extracts clean two-letter initials for Pashto/Dari/English names', () => {
  assert.equal(getInitials('احمد', 'کریم'), 'اک');
  assert.equal(getInitials('Zia', 'Ahmadi'), 'ZA');
  assert.equal(getInitials('بلال'), 'بل');
  assert.equal(getInitials(''), '؟');
});

test('isRenderablePhotoSrc validates supported image URLs and DataURLs', () => {
  assert.equal(isRenderablePhotoSrc('data:image/jpeg;base64,abc'), true);
  assert.equal(isRenderablePhotoSrc('blob:http://localhost:3000/123'), true);
  assert.equal(isRenderablePhotoSrc(''), false);
  assert.equal(isRenderablePhotoSrc('not-a-photo'), false);
});
