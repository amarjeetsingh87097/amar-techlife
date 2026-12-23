const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { ADMIN_KEY, MONGODB_URI, PORT = 5000 } = process.env;
if (!ADMIN_KEY || ADMIN_KEY.length < 12) {
  console.error('ADMIN_KEY set karo (kam se kam 12 characters).');
  process.exit(1);
}

// MONGODB_URI ho to MongoDB, warna leads.json (sirf local testing ke liye)
async function makeStore() {
  if (MONGODB_URI) {
    const { MongoClient } = require('mongodb');
    const client = await new MongoClient(MONGODB_URI).connect();
    const col = client.db('amartechlife').collection('leads');
    return {
      add: (l) => col.insertOne({ ...l }),
      all: () => col.find({}, { projection: { _id: 0 } }).sort({ createdAt: -1 }).toArray(),
      remove: (id) => col.deleteOne({ id }),
    };
  }
  const file = path.join(__dirname, 'leads.json');
  const read = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : []);
  const write = (x) => fs.writeFileSync(file, JSON.stringify(x, null, 2));
  return {
    add: async (l) => write([l, ...read()]),
    all: async () => read(),
    remove: async (id) => write(read().filter((l) => l.id !== id)),
  };
}

// Simple rate limit: har IP ko 15 minute mein `max` requests
function limit(max) {
  const hits = new Map();
  setInterval(() => hits.clear(), 15 * 60 * 1000).unref();
  return (req, res, next) => {
    const n = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, n);
    if (n > max) return res.status(429).json({ error: 'Too many requests, please try again later' });
    next();
  };
}

const hash = (s) => crypto.createHash('sha256').update(s).digest();
const admin = (req, res, next) =>
  crypto.timingSafeEqual(hash(req.get('x-admin-key') || ''), hash(ADMIN_KEY))
    ? next()
    : res.status(401).json({ error: 'Unauthorized' });

const clean = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

makeStore().then((store) => {
  const app = express();
  app.set('trust proxy', 1); // Render ke proxy ke peeche sahi IP
  app.use(express.json({ limit: '10kb' }));
  app.use(express.static(path.join(__dirname, 'public')));
  const safe = (fn) => (req, res, next) => fn(req, res).catch(next);
  const adminLimit = limit(100);

  app.post('/api/leads', limit(5), safe(async (req, res) => {
    const b = req.body || {};
    const lead = {
      name: clean(b.name, 60), phone: clean(b.phone, 10),
      service: clean(b.service, 40), message: clean(b.message, 500),
    };
    if (!lead.name || !/^[6-9]\d{9}$/.test(lead.phone)) {
      return res.status(400).json({ error: 'Invalid name or phone number' });
    }
    await store.add({
      id: crypto.randomUUID(), ...lead, createdAt: Date.now(),
      date: new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }),
    });
    res.json({ success: true });
  }));

  app.get('/api/leads', adminLimit, admin, safe(async (req, res) => res.json(await store.all())));
  app.delete('/api/leads/:id', adminLimit, admin, safe(async (req, res) => {
    await store.remove(req.params.id);
    res.json({ success: true });
  }));

  app.listen(PORT, () => console.log('Server: http://localhost:' + PORT));
}).catch((e) => { console.error(e); process.exit(1); });
