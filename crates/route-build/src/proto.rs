//! protobuf wire format as @bufbuild/protobuf's BinaryWriter writes it (ts-proto messages)
#[derive(Default)]
pub struct Writer {
    pub buf: Vec<u8>,
}

impl Writer {
    pub fn varint(&mut self, mut v: u64) {
        while v >= 0x80 {
            self.buf.push((v as u8) | 0x80);
            v >>= 7;
        }
        self.buf.push(v as u8);
    }
    pub fn tag(&mut self, field: u32, wire: u32) {
        self.varint(u64::from(field << 3 | wire));
    }
    pub fn uint32(&mut self, field: u32, v: u32) {
        self.tag(field, 0);
        self.varint(u64::from(v));
    }
    /// int32: negative values as 10-byte varints
    pub fn int32(&mut self, field: u32, v: i32) {
        self.tag(field, 0);
        self.varint(v as i64 as u64);
    }
    pub fn bytes(&mut self, field: u32, b: &[u8]) {
        self.tag(field, 2);
        self.varint(b.len() as u64);
        self.buf.extend_from_slice(b);
    }
    pub fn string(&mut self, field: u32, s: &str) {
        self.bytes(field, s.as_bytes());
    }
    pub fn float(&mut self, field: u32, v: f32) {
        self.tag(field, 5);
        self.buf.extend_from_slice(&v.to_le_bytes());
    }
    /// packed repeated uint32
    pub fn packed(&mut self, field: u32, vs: &[u32]) {
        let mut w = Writer::default();
        for &v in vs {
            w.varint(u64::from(v));
        }
        self.bytes(field, &w.buf);
    }
    /// an embedded message
    pub fn message(&mut self, field: u32, f: impl FnOnce(&mut Writer)) {
        let mut w = Writer::default();
        f(&mut w);
        self.bytes(field, &w.buf);
    }
}
