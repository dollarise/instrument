import { useEffect, useState } from 'react'
import { Activity, Archive, AudioLines, Clapperboard, CloudUpload, Film, FolderOpen, Gauge, Headphones, LayoutDashboard, Link2, LogOut, Music2, Settings, Sparkles, Youtube } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

type Menu = 'Dashboard' | 'Produksi Musik' | 'Video Jadi' | 'Channel YouTube' | 'Arsip' | 'Pengaturan'
const menus: { name: Menu; icon: typeof LayoutDashboard }[] = [
  { name: 'Dashboard', icon: LayoutDashboard },
  { name: 'Produksi Musik', icon: AudioLines },
  { name: 'Video Jadi', icon: Film },
  { name: 'Channel YouTube', icon: Youtube },
  { name: 'Arsip', icon: Archive },
  { name: 'Pengaturan', icon: Settings },
]

function App() {
  const [active, setActive] = useState<Menu>('Dashboard')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sessionEmail, setSessionEmail] = useState<string | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSessionEmail(data.session?.user.email ?? null))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setSessionEmail(session?.user.email ?? null))
    return () => data.subscription.unsubscribe()
  }, [])

  async function signIn(e: React.FormEvent) {
    e.preventDefault()
    if (!supabase) return
    setAuthBusy(true); setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setAuthError(error.message)
    setAuthBusy(false)
  }

  async function signOut() {
    await supabase?.auth.signOut()
  }

  if (!isSupabaseConfigured) return <SetupNotice />

  if (!sessionEmail) return (
    <main className="login-shell">
      <div className="login-card">
        <div className="brand-mark"><AudioLines size={27}/></div>
        <div className="eyebrow">INSTRUMENT STUDIO</div>
        <h1>Masuk ke ruang produksi</h1>
        <p className="muted">Kelola produksi musik instrumental dan video YouTube Anda.</p>
        <form onSubmit={signIn} className="login-form">
          <label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="nama@email.com"/></label>
          <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Password akun"/></label>
          {authError && <p className="error">{authError}</p>}
          <button className="primary full" disabled={authBusy}>{authBusy ? 'Memeriksa…' : 'Masuk'}</button>
        </form>
        <p className="tiny">Akun dibuat dan dikelola melalui Supabase Auth. Pendaftaran publik tidak tersedia.</p>
      </div>
    </main>
  )

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><AudioLines size={23}/></div><div><b>Instrument</b><span>STUDIO</span></div></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>{menus.map(item => { const Icon=item.icon; return <button key={item.name} className={active===item.name?'nav-item active':'nav-item'} onClick={()=>setActive(item.name)}><Icon size={18}/><span>{item.name}</span>{item.name==='Video Jadi' && <i className="nav-dot"/>}</button> })}</nav>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><Gauge size={17}/></div><b>Ruang produksi</b><p>Kelola audio, video, dan hasil render dalam satu tempat.</p><div className="storage-line"><span/></div><small>Storage terhubung melalui Supabase</small></div><div className="profile"><div className="avatar">{sessionEmail.slice(0,1).toUpperCase()}</div><div className="profile-copy"><b>{sessionEmail}</b><span>Workspace owner</span></div><button className="icon-button" title="Keluar" onClick={signOut}><LogOut size={17}/></button></div></div>
      </aside>
      <main className="main-area">
        <header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{active}</b></div><div className="top-actions"><span className="status"><i/> Sistem siap</span><div className="avatar small">{sessionEmail.slice(0,1).toUpperCase()}</div></div></header>
        <div className="page-content">
          {active==='Dashboard' ? <Dashboard onStart={()=>setActive('Produksi Musik')}/> : <SectionPage name={active}/>}
        </div>
      </main>
    </div>
  )
}

function Dashboard({onStart}:{onStart:()=>void}) {
  return <>
    <section className="welcome-row"><div><div className="eyebrow">WORKSPACE OVERVIEW</div><h1>Dashboard</h1><p className="muted">Selamat datang. Siapkan audio dan video latar untuk mulai produksi.</p></div><button className="primary" onClick={onStart}><Sparkles size={17}/> Produksi video baru</button></section>
    <section className="hero-panel"><div className="hero-copy"><div className="hero-tag"><Sparkles size={14}/> LONG-FORM MUSIC VIDEO</div><h2>Dari instrumental menjadi<br/><em>pengalaman visual.</em></h2><p>Gabungkan musik dan visual pilihan Anda menjadi video panjang siap tayang di YouTube.</p><button className="light-button" onClick={onStart}>Mulai produksi <span>↗</span></button></div><div className="hero-art"><div className="orb orb-one"/><div className="orb orb-two"/><div className="art-ring"><Music2 size={54}/></div><div className="waveform">{Array.from({length:34},(_,i)=><i key={i} style={{height:(14+Math.abs(Math.sin(i*.68))*65)+'%'}}/>)}</div><div className="duration-chip"><Activity size={14}/> 01:00 — 06:00 JAM</div></div></section>
    <div className="section-heading"><div><h3>Alur produksi</h3><p className="muted">Empat langkah dari file mentah hingga publikasi.</p></div></div>
    <section className="steps-grid">
      <Step icon={<CloudUpload/>} number="01" title="Upload bahan" desc="Masukkan audio instrumental dan video latar 7–8 menit."/>
      <Step icon={<Clapperboard/>} number="02" title="Proses & render" desc="Video di-loop dengan transisi halus dan durasi mengikuti audio."/>
      <Step icon={<Sparkles/>} number="03" title="Metadata AI" desc="Buat judul, deskripsi, dan tag lalu edit sebelum upload."/>
      <Step icon={<Youtube/>} number="04" title="Publikasikan" desc="Kirim ke satu channel YouTube dan simpan catatan ke arsip."/>
    </section>
    <section className="notice-panel"><div className="notice-icon"><Headphones size={19}/></div><div><b>Mesin render belum dihubungkan</b><p>Fondasi workspace tersedia. Tahap berikutnya adalah menyiapkan pipeline FFmpeg agar proses video 1–6 jam berjalan di server, bukan di tab browser.</p></div><span className="pill">Tahap berikutnya</span></section>
  </>
}

function Step({icon,number,title,desc}:{icon:React.ReactNode;number:string;title:string;desc:string}) {
  return <article className="step-card"><div className="step-top"><div className="step-icon">{icon}</div><span>{number}</span></div><h4>{title}</h4><p>{desc}</p></article>
}

function SectionPage({name}:{name:Menu}) {
  const copy:Record<Menu,{icon:typeof FolderOpen;title:string;desc:string;items:string[]}> = {
    Dashboard:{icon:LayoutDashboard,title:'Dashboard',desc:'Ringkasan aktivitas workspace.',items:[]},
    'Produksi Musik':{icon:AudioLines,title:'Produksi Musik',desc:'Upload audio instrumental dan video latar untuk membuat video berdurasi 1 sampai 6 jam.',items:['Audio instrumental (MP3, WAV, M4A)','Video latar (MP4, MOV) — disarankan 7–8 menit','Durasi output: 1, 2, 3, 4, 5, atau 6 jam']},
    'Video Jadi':{icon:Film,title:'Video Jadi',desc:'Video yang selesai dirender dan menunggu pemeriksaan metadata serta upload.',items:['Preview video','Edit judul, deskripsi, dan tag AI','Kirim ke channel YouTube']},
    'Channel YouTube':{icon:Youtube,title:'Channel YouTube',desc:'Hubungkan satu channel YouTube untuk publikasi.',items:['Satu channel aktif','OAuth 2.0','Status koneksi dan izin upload']},
    Arsip:{icon:Archive,title:'Arsip',desc:'Riwayat video yang sudah berhasil dikirim ke YouTube.',items:['Judul dan metadata','URL YouTube dan tanggal upload','Hapus satu arsip atau hapus banyak arsip']},
    Pengaturan:{icon:Settings,title:'Pengaturan',desc:'Konfigurasi akun, layanan AI, penyimpanan, dan worker render.',items:['Status Supabase','Konfigurasi AI metadata','Status mesin FFmpeg']},
  }
  const data=copy[name], Icon=data.icon
  return <><div className="eyebrow">INSTRUMENT STUDIO</div><div className="section-page-title"><div><h1>{data.title}</h1><p className="muted">{data.desc}</p></div><span className="page-icon"><Icon size={24}/></span></div><div className="placeholder-panel"><div className="placeholder-symbol"><Icon size={26}/></div><h2>{name==='Produksi Musik'?'Siapkan bahan produksi':name==='Channel YouTube'?'Hubungkan channel Anda':name==='Arsip'?'Arsip publikasi':name==='Video Jadi'?'Belum ada video jadi':'Pengaturan workspace'}</h2><p>Modul ini sudah masuk dalam struktur aplikasi. Integrasi fungsional akan ditambahkan bertahap setelah database, penyimpanan, dan layanan backend disiapkan.</p><ul>{data.items.map(x=><li key={x}>{x}</li>)}</ul><span className="pill">Belum aktif</span></div></>
}

function SetupNotice() {
  return <main className="login-shell"><div className="login-card"><div className="brand-mark"><AudioLines size={27}/></div><div className="eyebrow">INSTRUMENT STUDIO</div><h1>Konfigurasi belum lengkap</h1><p className="muted">Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada environment Cloudflare Pages atau file .env.local untuk menjalankan login.</p></div></main>
}

export default App
