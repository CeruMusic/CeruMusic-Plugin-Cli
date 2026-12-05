(module
  ;; A stereo PCM frame has two 16-bit samples (four bytes).
  (func (export "complete_frames") (param $byte_length i32) (result i32)
    local.get $byte_length
    i32.const 4
    i32.div_u))
