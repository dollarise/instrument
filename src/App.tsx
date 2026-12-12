import { useCallback, useEffect, useState } from 'react'
import { Activity, AudioLines, CalendarClock, CheckCircle2, Clapperboard, CloudUpload, Film, FolderOpen, Gauge, Headphones, ImagePlus, LayoutDashboard, LogOut, Music2, RefreshCw, Settings, Sparkles, Youtube, FileVideo, Repeat2 } from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { Upload } from 'tus-js-client'
import { isSupabaseConfigured, supabase, supabaseUrl, supabasePublishableKey } from './lib/supabase'

type Menu = 'Dashboard' | 'Produksi Musik' | 'Video Jadi' | 'Catatan' | 'Channel YouTube' | 'Alat Bantu' | 'Pengaturan'
type Production = { id:string; title:string; status:string; target_duration_hours:number; audio_path:string|null; background_video_path:string|null; created_at:string; error_message:string|null; render_progress:number; metadata:Record<string,any>|null }
const menus: { name: Menu; icon: typeof LayoutDashboard }[] = [
  { name: 'Dashboard', icon: LayoutDashboard }, { name: 'Produksi Musik', icon: AudioLines },
  { name: 'Video Jadi', icon: Film }, { name: 'Catatan', icon: CalendarClock },
  { name: 'Alat Bantu', icon: Repeat2 }, { name: 'Pengaturan', icon: Settings },
]
const audioTypes = ['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/mp4','audio/aac','audio/flac','audio/x-m4a']
const videoTypes = ['video/mp4','video/quicktime','video/x-matroska','video/webm']

function App() {
  const [active, setActive] = useState<Menu>('Dashboard')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [user, setUser] = useState<User | null>(null)
  const [authBusy, setAuthBusy] = useState(false)
  const [authError, setAuthError] = useState('')
  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null))
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null))
    return () => data.subscription.unsubscribe()
  }, [])
  async function signIn(e: React.FormEvent) {
    e.preventDefault(); if (!supabase) return
    setAuthBusy(true); setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setAuthError(error.message)
    setAuthBusy(false)
  }
  if (!isSupabaseConfigured) return <SetupNotice />
  if (!user) return <main className="login-shell"><div className="login-card"><div className="brand-mark"><AudioLines size={27}/></div><div className="eyebrow">INSTRUMENT STUDIO</div><h1>Masuk ke ruang produksi</h1><p className="muted">Kelola produksi musik instrumental dan video YouTube Anda.</p><form onSubmit={signIn} className="login-form"><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="nama@email.com"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="Password akun"/></label>{authError && <p className="error">{authError}</p>}<button className="primary full" disabled={authBusy}>{authBusy ? 'Memeriksa…' : 'Masuk'}</button></form><p className="tiny">Akun dibuat dan dikelola melalui Supabase Auth. Pendaftaran publik tidak tersedia.</p></div></main>
  return <div className="app-shell"><aside className="sidebar"><div className="brand"><div className="brand-mark"><AudioLines size={23}/></div><div><b>Instrument</b><span>STUDIO</span></div></div><div className="workspace-label">WORKSPACE</div><nav>{menus.map(item=>{const Icon=item.icon;return <button key={item.name} className={active===item.name?'nav-item active':'nav-item'} onClick={()=>setActive(item.name)}><Icon size={18}/><span>{item.name}</span></button>})}</nav><div className="sidebar-bottom"><div className="storage-card"><div className="storage-icon"><Gauge size={17}/></div><b>Ruang produksi</b><p>Kelola audio, video, dan hasil render dalam satu tempat.</p><div className="storage-line"><span/></div><small>Storage terhubung melalui Supabase</small></div><div className="profile"><div className="avatar">{(user.email??'U').slice(0,1).toUpperCase()}</div><div className="profile-copy"><b>{user.email}</b><span>Workspace owner</span></div><button className="icon-button" title="Keluar" onClick={()=>supabase?.auth.signOut()}><LogOut size={17}/></button></div></div></aside><main className="main-area"><header className="topbar"><div className="crumb">Workspace <span>/</span> <b>{active}</b></div><div className="top-actions"><span className="status"><i/> Sistem siap</span><div className="avatar small">{(user.email??'U').slice(0,1).toUpperCase()}</div></div></header><div className="page-content">{active==='Dashboard'?<Dashboard onStart={()=>setActive('Produksi Musik')}/>:active==='Produksi Musik'?<ProductionPage user={user}/>:active==='Video Jadi'?<ReadyVideosPage/>:active==='Catatan'?<ScheduleNotesPage user={user}/>:active==='Channel YouTube'?<YouTubeChannelPage user={user}/> :active==='Alat Bantu'?<ToolsPage/>:active==='Pengaturan'?<SettingsPage onOpenYouTube={()=>setActive('Channel YouTube')}/>:<SectionPage name={active}/>}</div></main></div>
}

function Dashboard({onStart}:{onStart:()=>void}) {
 return <><section className="welcome-row"><div><div className="eyebrow">WORKSPACE OVERVIEW</div><h1>Dashboard</h1><p className="muted">Selamat datang. Siapkan audio dan video latar untuk mulai produksi.</p></div><button className="primary" onClick={onStart}><Sparkles size={17}/> Produksi video baru</button></section><section className="hero-panel"><div className="hero-copy"><div className="hero-tag"><Sparkles size={14}/> LONG-FORM MUSIC VIDEO</div><h2>Dari instrumental menjadi<br/><em>pengalaman visual.</em></h2><p>Gabungkan musik dan visual pilihan Anda menjadi video panjang siap tayang di YouTube.</p><button className="light-button" onClick={onStart}>Mulai produksi <span>↗</span></button></div><div className="hero-art"><div className="orb orb-one"/><div className="orb orb-two"/><div className="art-ring"><Music2 size={54}/></div><div className="waveform">{Array.from({length:34},(_,i)=><i key={i} style={{height:(14+Math.abs(Math.sin(i*.68))*65)+'%'}}/>)}</div><div className="duration-chip"><Activity size={14}/> 01:00 — 06:00 JAM</div></div></section><div className="section-heading"><div><h3>Alur produksi</h3><p className="muted">Empat langkah dari file mentah hingga publikasi.</p></div></div><section className="steps-grid"><Step icon={<CloudUpload/>} number="01" title="Upload bahan" desc="Masukkan audio instrumental dan video latar 7–8 detik."/><Step icon={<Clapperboard/>} number="02" title="Proses & render" desc="Visual di-loop dengan crossfade, sedangkan audio disusun sesuai durasi pilihan."/><Step icon={<Sparkles/>} number="03" title="Metadata AI" desc="Buat judul, deskripsi, dan tag lalu edit sebelum upload."/><Step icon={<Youtube/>} number="04" title="Publikasikan" desc="Kirim ke satu channel YouTube dan simpan catatan ke arsip."/></section><section className="notice-panel"><div className="notice-icon"><Headphones size={19}/></div><div><b>Tahap produksi bahan sudah tersedia</b><p>Upload audio dan video latar melalui menu Produksi Musik. Worker FFmpeg sudah aktif; bahan yang disimpan akan masuk ke antrean render.</p></div><span className="pill">Fondasi aktif</span></section></>
}
function Step({icon,number,title,desc}:{icon:React.ReactNode;number:string;title:string;desc:string}) {return <article className="step-card"><div className="step-top"><div className="step-icon">{icon}</div><span>{number}</span></div><h4>{title}</h4><p>{desc}</p></article>}

function ProductionPage({user}:{user:User}) {
 const [title,setTitle]=useState('Produksi musik baru')
 const [hours,setHours]=useState('2')
 const [audioFile,setAudioFile]=useState<File|null>(null)
 const [backgroundFile,setBackgroundFile]=useState<File|null>(null)
 const [backgroundType,setBackgroundType]=useState<'video'|'image'>('video')
 const [items,setItems]=useState<Production[]>([])
 const [busy,setBusy]=useState(false)
 const [loading,setLoading]=useState(true)
 const [message,setMessage]=useState('')
 const [error,setError]=useState('')
 const load=useCallback(async(showLoading=true)=>{if(!supabase)return;if(showLoading)setLoading(true);const {data,error}=await supabase.from('productions').select('id,title,status,target_duration_hours,audio_path,background_video_path,created_at,error_message,render_progress,metadata').order('created_at',{ascending:false});if(error)setError(error.message);else setItems((data??[]) as Production[]);setLoading(false)},[])
 useEffect(()=>{void load()},[load])
 useEffect(()=>{const timer=window.setInterval(()=>{if(items.some(item=>item.status==='queued'||item.status==='processing'))void load(false)},4000);return()=>window.clearInterval(timer)},[items,load])
  function validate() {
    if(!audioFile||!backgroundFile){setError('Pilih satu file musik instrumental dan satu latar.');return false}
    const validAudio=(file:File)=>audioTypes.includes(file.type)||/\.(mp3|wav|m4a|aac|flac|ogg)$/i.test(file.name)
    if(!validAudio(audioFile)){setError('Format audio harus MP3, WAV, M4A, AAC, FLAC, atau OGG.');return false}
    const validBackground=backgroundType==='video'
      ? videoTypes.includes(backgroundFile.type)||/\.(mp4|mov|mkv|webm)$/i.test(backgroundFile.name)
      : ['image/jpeg','image/png','image/webp'].includes(backgroundFile.type)||/\.(jpg|jpeg|png|webp)$/i.test(backgroundFile.name)
    if(!validBackground){setError(backgroundType==='video'?'Format video harus MP4, MOV, MKV, atau WEBM.':'Format gambar harus JPG, PNG, atau WEBP.');return false}
    return true
  }
 async function createProduction(e:React.FormEvent) {
   e.preventDefault();if(!supabase||!validate())return
   setBusy(true);setError('');setMessage('')
   const id=crypto.randomUUID()
   const safe=(name:string)=>name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)
   const audioPath=user.id+'/'+id+'/music-'+safe(audioFile!.name)
   const backgroundPath=user.id+'/'+id+'/background-'+safe(backgroundFile!.name)
   try {
     const {error:insertError}=await supabase.from('productions').insert({id,user_id:user.id,title:title.trim()||'Produksi musik baru',status:'draft',target_duration_hours:Number(hours)})
     if(insertError)throw insertError
     await uploadResumable('instrument-audio',audioPath,audioFile!)
     await uploadResumable('instrument-background',backgroundPath,backgroundFile!)
     const {error:updateError}=await supabase.from('productions').update({audio_path:audioPath,background_video_path:backgroundPath,status:'queued',metadata:{audio_tracks:[{path:audioPath,duration_weight:1}],background_type:backgroundType}}).eq('id',id)
     if(updateError)throw updateError
     setMessage('Bahan berhasil diunggah dan tersimpan. Produksi menunggu worker render aktif.')
     setAudioFile(null);setBackgroundFile(null);setBackgroundType('video');setTitle('Produksi musik baru');await load()
   } catch(err) {
     const reason=err instanceof Error?err.message:'Terjadi kesalahan saat menyimpan produksi.'
     setError(reason+' Data produksi yang belum lengkap dapat diperiksa kembali.')
     await load()
   } finally {setBusy(false)}
 }
 const statusLabel:Record<string,string>={draft:'Draft',queued:'Menunggu render',processing:'Sedang diproses',rendered:'Video jadi',uploading:'Mengunggah',uploaded:'Terunggah',failed:'Gagal',cancelled:'Dibatalkan'}
 const progressStageLabels:Record<string,string>={preparing:'Menyiapkan produksi',downloading:'Mengunduh bahan',preparing_render:'Menyiapkan proses render',rendering:'Merender video',uploading_drive:'Mengunggah ke Google Drive',completed:'Selesai',failed:'Gagal'}
 return <><div className="eyebrow">PRODUCTION WORKSPACE</div><section className="section-page-title"><div><h1>Produksi Musik</h1><p className="muted">Unggah satu file instrumental dan video atau gambar latar untuk menyiapkan produksi 1–6 jam.</p></div><span className="page-icon"><AudioLines size={24}/></span></section><div className="production-layout"><form className="production-form" onSubmit={createProduction}><div className="form-heading"><div><h2>Buat produksi baru</h2><p>File asli disimpan secara privat pada penyimpanan akun Anda. Hasil MP4 disimpan di Google Drive pribadi.</p></div><span className="pill">Upload bahan</span></div><label className="field-label">Nama produksi<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={100} placeholder="Contoh: Piano Relaxing Music"/></label><label className="field-label">Durasi video akhir<select value={hours} onChange={e=>setHours(e.target.value)}>{[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n} jam</option>)}</select></label><div className="upload-grid"><FilePicker icon={<AudioLines/>} title="Musik instrumental" hint="Pilih satu file audio · MP3, WAV, M4A, AAC, FLAC, OGG" file={audioFile} accept=".mp3,.wav,.m4a,.aac,.flac,.ogg,audio/*" onPick={setAudioFile}/><div className="field-label"><span>Jenis latar</span><div className="metadata-settings-grid"><button type="button" className={backgroundType==='video'?'primary':'secondary'} onClick={()=>{setBackgroundType('video');setBackgroundFile(null)}}>Pakai video latar</button><button type="button" className={backgroundType==='image'?'primary':'secondary'} onClick={()=>{setBackgroundType('image');setBackgroundFile(null)}}>Pakai gambar latar</button></div><FilePicker icon={<FileVideo/>} title={backgroundType==='video'?'Video latar':'Gambar latar'} hint={backgroundType==='video'?'MP4, MOV, MKV, WEBM · Disarankan 7–8 detik':'JPG, PNG, WEBP · Gambar diam sepanjang video'} file={backgroundFile} accept={backgroundType==='video'?'.mp4,.mov,.mkv,.webm,video/*':'.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp'} onPick={setBackgroundFile}/></div></div>{error&&<p className="error form-feedback">{error}</p>}{message&&<p className="success form-feedback"><CheckCircle2 size={16}/>{message}</p>}<button className="primary full" disabled={busy}>{busy?'Mengunggah bahan…':'Simpan bahan produksi'}</button><p className="tiny">Setelah disimpan, produksi masuk antrean dan worker akan mulai merender otomatis.</p></form><aside className="production-info"><div className="info-icon"><Clapperboard size={22}/></div><h3>Ketentuan bahan</h3><ul><li>Gunakan audio instrumental yang Anda miliki hak penggunaannya.</li><li>Gunakan tepat satu file musik instrumental. Musik akan diulang halus sesuai durasi video.</li><li>Pilih satu: video latar pendek atau gambar latar diam.</li><li>Durasi hasil mengikuti pilihan 1–6 jam. Bagian musik pendek akan diulang dengan crossfade.</li><li>File disimpan privat dan hanya dapat diakses akun Anda.</li></ul><div className="info-note"><b>Transisi video</b><p>Worker membuat loop visual dengan crossfade 2 detik agar sambungan terasa lebih halus.</p></div></aside></div><section className="production-list"><div className="list-heading"><div><h2>Riwayat produksi</h2><p className="muted">Daftar bahan yang pernah Anda simpan.</p></div><button className="icon-button refresh" onClick={()=>void load()} title="Muat ulang"><RefreshCw size={17}/></button></div>{loading?<p className="muted">Memuat data…</p>:items.length===0?<div className="empty-state"><FolderOpen size={26}/><b>Belum ada produksi</b><span>Produksi yang Anda simpan akan muncul di sini.</span></div>:<div className="production-table">{items.map(item=><div className="production-row" key={item.id}><div className="row-file"><div className="row-file-icon"><Music2 size={18}/></div><div><b>{item.title}</b><span>{new Date(item.created_at).toLocaleString('id-ID')} · {item.target_duration_hours} jam</span></div></div><div className="row-status"><span className={'status-pill '+item.status}>{statusLabel[item.status]??item.status}</span>{(item.status==='queued'||item.status==='processing')&&<div className="production-progress"><div className="progress-copy"><span>{item.status==='queued'?'Menunggu worker':(progressStageLabels[item.metadata?.progress?.stage]??'Sedang diproses')}</span><b>{Math.max(0,Math.min(100,Number(item.render_progress)||0))}%</b></div><div className="progress-track"><i style={{width:Math.max(0,Math.min(100,Number(item.render_progress)||0))+'%'}}/></div><small>{item.metadata?.progress?.detail??(item.status==='queued'?'Produksi masuk antrean render.':'Memproses produksi di server.')}</small></div>}{item.status==='rendered'&&<small className="progress-complete">100% · Video tersimpan di Google Drive</small>}{item.error_message&&<small className="row-error">{item.error_message}</small>}</div></div>)}</div>}</section></>
}
function uploadResumable(bucket:string,path:string,file:File):Promise<void> {
 return new Promise(async(resolve,reject)=>{
  if(!supabase||!supabaseUrl||!supabasePublishableKey){reject(new Error('Supabase belum dikonfigurasi.'));return}
  const {data,error}=await supabase.auth.getSession()
  if(error||!data.session?.access_token){reject(new Error('Sesi login tidak tersedia. Silakan masuk kembali.'));return}
  const task=new Upload(file,{
   endpoint:supabaseUrl+'/storage/v1/upload/resumable',
   retryDelays:[0,1000,3000,5000,10000],
   headers:{authorization:'Bearer '+data.session.access_token,apikey:supabasePublishableKey},
   metadata:{bucketName:bucket,objectName:path,contentType:file.type||'application/octet-stream',cacheControl:'3600'},
   chunkSize:6*1024*1024,
   onError:(err)=>reject(err),
   onSuccess:()=>resolve(),
  })
  task.start()
 })
}
type ReadyVideo = { id:string; title:string; drive_file_id:string; created_at:string; target_duration_hours:number; output_duration_seconds:number|null; metadata:Record<string,any>|null }
type YouTubeDraft = { title:string; description:string; tags:string; hashtags:string; thumbnail_prompt:string; thumbnail_path:string; thumbnail_filename:string; playlist:string; category:string; language:string; audience:string; visibility:string; publish_schedule:string; publish_date_et:string; publish_time_et:string; publish_at:string|null; filename:string }
function zonedParts(value:string,timeZone:string){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value))
 return Object.fromEntries(parts.filter(p=>p.type!=='literal').map(p=>[p.type,p.value])) as Record<string,string>
}
function defaultNewYorkSchedule(){
 const p=zonedParts(new Date().toISOString(),'America/New_York')
 const today=`${p.year}-${p.month}-${p.day}`
 const date=Number(p.hour)>=18?new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)+1)).toISOString().slice(0,10):today
 return {date,time:'18:00'}
}
function isoToZonedInputs(value:string|null|undefined,timeZone='America/New_York'){
 if(!value)return {date:'',time:'18:00'}
 const p=zonedParts(value,timeZone)
 return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`}
}
function zonedInputToISO(dateValue:string,timeValue:string,timeZone='America/New_York'){
 if(!dateValue||!timeValue)return null
 const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue)
 const clock=/^(\d{2}):(\d{2})$/.exec(timeValue)
 if(!match||!clock)return null
 const wanted={year:Number(match[1]),month:Number(match[2]),day:Number(match[3]),hour:Number(clock[1]),minute:Number(clock[2]),second:0}
 if(wanted.month<1||wanted.month>12||wanted.day<1||wanted.day>31||wanted.hour>23||wanted.minute>59)return null
 const target=Date.UTC(wanted.year,wanted.month-1,wanted.day,wanted.hour,wanted.minute)
 let candidate=target
 for(let i=0;i<5;i++){
  const p=zonedParts(new Date(candidate).toISOString(),timeZone)
  const represented=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second))
  const delta=target-represented
  candidate+=delta
  if(delta===0)break
 }
 const matchesRequestedTime=(instant:number)=>{
  const p=zonedParts(new Date(instant).toISOString(),timeZone)
  return Number(p.year)===wanted.year&&Number(p.month)===wanted.month&&Number(p.day)===wanted.day&&Number(p.hour)===wanted.hour&&Number(p.minute)===wanted.minute
 }
 if(!matchesRequestedTime(candidate))return null
 // During the autumn DST change, a local time such as 01:30 occurs twice.
 // Reject it rather than silently choosing one of two different UTC instants.
 for(let offset=-180;offset<=180;offset+=15){
  if(offset!==0&&matchesRequestedTime(candidate+offset*60_000))return null
 }
 return new Date(candidate).toISOString()
}
function nextUniqueNewYorkSchedule(videos:ReadyVideo[],excludeId:string){
 const occupied=new Set<string>()
 for(const item of videos){
  if(item.id===excludeId)continue
  const draft=item.metadata?.youtube_draft
  const candidates=[draft?.publish_at,item.metadata?.youtube_upload?.scheduled_publish_at]
  const date=typeof draft?.publish_date_et==='string'?draft.publish_date_et:''
  const time=typeof draft?.publish_time_et==='string'?draft.publish_time_et:''
  if(date&&time)candidates.push(zonedInputToISO(date,time))
  for(const value of candidates){
   if(typeof value==='string'&&value){
    const instant=new Date(value)
    if(!Number.isNaN(instant.getTime()))occupied.add(instant.toISOString())
   }
  }
 }
 const now=Date.now()
 const p=zonedParts(new Date(now).toISOString(),'America/New_York')
 const start=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day))
 for(let offset=0;offset<31;offset++){
  const date=new Date(start+offset*86400000).toISOString().slice(0,10)
  for(const time of ['18:00','21:00']){
   const instant=zonedInputToISO(date,time)
   if(instant&&new Date(instant).getTime()>now&&!occupied.has(instant))return {date,time}
  }
 }
 return defaultNewYorkSchedule()
}
function formatZoned(value:string|null|undefined,timeZone:string){
 if(!value)return 'Belum dipilih'
 return new Intl.DateTimeFormat('id-ID',{timeZone,weekday:'long',day:'2-digit',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'short'}).format(new Date(value))
}
function defaultYouTubeDraft():YouTubeDraft {
 return {
  title:'1 Hour Cozy Rainy Night Ambience ☾ Peaceful Sleep Soundscape | Stillora Ambient',
  description:`🌙 Welcome to Stillora Ambient

Find a quiet moment in a cozy midnight atmosphere.

Settle into a peaceful bedroom scene with a softly sleeping cat and a gentle, rain-inspired ambient soundscape. Let this one-hour atmosphere accompany your evening wind-down, reading, meditation, or rest.

✦ 𝐏𝐞𝐫𝐟𝐞𝐜𝐭 𝐅𝐨𝐫
☾ Unwinding before sleep
♫ Quiet reading & relaxation
☁ Meditation and peaceful moments

Take a deep breath, slow down, and let the day gently fade away.

✧ 𝐒𝐭𝐢𝐥𝐥𝐨𝐫𝐚 𝐀𝐦𝐛𝐢𝐞𝐧𝐭
Find Your Quiet in the Rain. ✨

If this soundscape brings you a little peace, consider subscribing for more quiet nights and calming atmospheres.`,
  tags:'Stillora Ambient, rainy night ambience, cozy bedroom ambience, sleep music, peaceful sleep, relaxing ambient music, one hour ambience, 1 hour sleep music, night relaxation, calming soundscape, meditation ambience, reading ambience, cozy night, sleeping cat, rain inspired ambience',
  hashtags:'#StilloraAmbient #RainyNightAmbience #SleepMusic #CozyAmbience #RelaxingSoundscape',
  thumbnail_prompt:'Create a premium cinematic 16:9 YouTube thumbnail for Stillora Ambient. Show a cozy luxury room at midnight with a clearly visible elegant warm glowing fireplace, comfortable armchair, refined natural wood details, soft amber firelight, and a large window overlooking a peaceful pine forest in gentle rain. Use deep midnight navy and slate-blue tones with champagne-gold highlights. Compose the room and fireplace on the right, leaving clean darker negative space on the left for typography. ADD THESE EXACT WORDS, large and perfectly legible even at small YouTube thumbnail size: main headline “AMBER RAIN”; subtitle “BENEATH THE QUIET PINES”; small supporting line “2 HOURS • SLEEP AMBIENCE”; small channel name “STILLORA AMBIENT”. Use elegant premium uppercase serif typography in warm ivory and champagne gold, with clear hierarchy, strong contrast, generous margins, and no overlap with the fireplace or focal details. Spell every phrase exactly as provided. Do not omit text, invent extra words, add random letters, misspell words, or include unrelated logos or watermarks. Photorealistic, cinematic, sophisticated, uncluttered, cozy luxury interior.',
  thumbnail_path:'',
  thumbnail_filename:'',
  playlist:'Otomatis — dipilih dari playlist channel saat upload',
  category:'Music',
  language:'English',
  audience:'not_made_for_kids',
  visibility:'public',
  publish_schedule:'Belum dijadwalkan — tunggu video final ditinjau dan disetujui.',
  publish_date_et:defaultNewYorkSchedule().date,
  publish_time_et:'18:00',
  publish_at:zonedInputToISO(defaultNewYorkSchedule().date,'18:00'),
  filename:'stillora-ambient-1-hour-cozy-rainy-night-ambience.mp4'
 }
}
function titleCaseTheme(value:string){
 return value.split(' ').filter(Boolean).map((word,index)=>index>0&&['and','the','of','in','over','beneath','on','with'].includes(word.toLowerCase())?word.toLowerCase():word.charAt(0).toUpperCase()+word.slice(1).toLowerCase()).join(' ')
}
function themeFromVideo(video:ReadyVideo) {
 const tracks=Array.isArray(video.metadata?.audio_tracks)?video.metadata.audio_tracks:[]
 const path=typeof tracks[0]?.path==='string'?tracks[0].path:''
 let raw=path.split('/').pop()||''
 raw=raw.replace(/^music[-_]/i,'').replace(/\.(mp3|wav|m4a|aac|flac|ogg)$/i,'').replace(/^redvid[\s_-]*io[\s_-]*/i,'')
 const cleaned=raw.replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim()
 const fallback=(video.title||'Ambient Rain Soundscape').replace(/\s+/g,' ').trim()
 return titleCaseTheme(cleaned&&cleaned.toLowerCase()!=='produksi musik baru'?cleaned:fallback)
}
function contextualYouTubeDraft(video:ReadyVideo,allVideos:ReadyVideo[]=[video]):YouTubeDraft {
 const theme=themeFromVideo(video)
 const hours=Math.max(1,Math.round((video.output_duration_seconds??video.target_duration_hours*3600)/3600))
 const slug=theme.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
 const schedule=nextUniqueNewYorkSchedule(allVideos,video.id)
 return {
  ...defaultYouTubeDraft(),
  title:(/ocean|sea|shore|coast|lighthouse|wave/i.test(theme)?'🌊':/forest|pine|woodland|tree/i.test(theme)?'🌲':/rain|storm|window/i.test(theme)?'🌧':'🌙')+' '+theme+' ☾ '+hours+' '+(hours===1?'Hour':'Hours')+' of Peaceful Sleep & Relaxing Ambient | Stillora Ambient ✨',
  description:'🌙 Welcome to Stillora Ambient\n\nSettle into '+theme+', a calm ambient soundscape created for quiet evenings and restful moments.\n\nLet this atmosphere accompany your sleep, reading, meditation, or relaxation. Take a deep breath, slow down, and let the day gently fade away.\n\n✦ 𝐏𝐞𝐫𝐟𝐞𝐜𝐭 𝐅𝐨𝐫\n☾ Unwinding before sleep\n♫ Quiet reading & relaxation\n☁ Meditation and peaceful moments\n\n✧ 𝐒𝐭𝐢𝐥𝐥𝐨𝐫𝐚 𝐀𝐦𝐛𝐢𝐞𝐧𝐭\nFind Your Quiet in the Rain. ✨\n\nIf this soundscape brings you a little peace, consider subscribing for more calming atmospheres.',
  tags:'Stillora Ambient, '+theme+', ambient music, sleep music, relaxing ambient, peaceful sleep, calming soundscape, meditation ambience, relaxation music, night ambience',
  hashtags:'#StilloraAmbient #AmbientMusic #SleepMusic #RelaxingSoundscape',
  thumbnail_prompt:'Create a premium cinematic 16:9 YouTube thumbnail for Stillora Ambient, inspired by the music theme: '+theme+'. Show a cozy luxury room at midnight with a clearly visible elegant warm glowing fireplace, comfortable armchair, refined natural wood details, soft amber firelight, and a large window showing an atmospheric exterior that matches this music theme. Use deep midnight navy and slate-blue tones with champagne-gold highlights. Compose the room and fireplace on the right, leaving clean darker negative space on the left for typography. ADD THESE EXACT WORDS: main headline “'+theme.toUpperCase()+'”; subtitle “'+hours+' '+(hours===1?'HOUR':'HOURS')+' OF PEACEFUL AMBIENCE”; small channel name “STILLORA AMBIENT”. Use elegant premium uppercase serif typography in warm ivory and champagne gold, with clear hierarchy, strong contrast, generous margins, and readability at small YouTube thumbnail size. Spell every phrase exactly as provided; do not omit text, invent extra words, add random letters, misspell words, or include unrelated logos or watermarks. Photorealistic, cinematic, sophisticated, uncluttered cozy luxury interior.',
  publish_date_et:schedule.date,
  publish_time_et:schedule.time,
  publish_at:zonedInputToISO(schedule.date,schedule.time),
  filename:'stillora-ambient-'+slug+'-'+hours+'-hour'+(hours===1?'':'s')+'.mp4'
 }
}
function draftFromVideo(video:ReadyVideo,allVideos:ReadyVideo[]=[video]):YouTubeDraft {
 const base=contextualYouTubeDraft(video,allVideos)
 const saved=video.metadata?.youtube_draft
 if(!saved||typeof saved!=='object')return base
 const legacyTitle=saved.title==='1 Hour Cozy Rainy Night Ambience ☾ Peaceful Sleep Soundscape | Stillora Ambient'
 const savedThumbnail=typeof saved.thumbnail_prompt==='string'?saved.thumbnail_prompt:''
 const isLegacyPlainThumbnail=/no text|no letters|no words|no typography|image must contain only the visual scene|absolutely no text/i.test(savedThumbnail)
 const contaminated=/redvid[\s_-]*io|\.mp3\b|\.wav\b|\.m4a\b/i.test([saved.title,saved.description,saved.tags,saved.thumbnail_prompt,saved.filename].map(value=>Array.isArray(value)?value.join(' '):String(value||'')).join(' '))
 const savedTime=isoToZonedInputs(typeof saved.publish_at==='string'?saved.publish_at:null)
 const savedDate=typeof saved.publish_date_et==='string'&&saved.publish_date_et.trim()?saved.publish_date_et:(savedTime.date||base.publish_date_et)
 const savedClock=typeof saved.publish_time_et==='string'&&saved.publish_time_et?saved.publish_time_et:(savedTime.time||base.publish_time_et)
 const savedAt=zonedInputToISO(savedDate,savedClock)
 const occupied=allVideos.some(other=>{
  if(other.id===video.id)return false
  const otherDraft=other.metadata?.youtube_draft
  const candidates=[otherDraft?.publish_at,other.metadata?.youtube_upload?.scheduled_publish_at]
  return candidates.some(value=>typeof value==='string'&&value.length>0&&Boolean(savedAt)&&new Date(value as string).toISOString()===savedAt)
 })
 const needsNewSlot=video.metadata?.youtube_upload?.status!=='uploaded'&&savedAt!==null&&(new Date(savedAt).getTime()<=Date.now()||occupied)
 const schedule=needsNewSlot?nextUniqueNewYorkSchedule(allVideos,video.id):{date:savedDate,time:savedClock}
 const scheduleAt=zonedInputToISO(schedule.date,schedule.time)
 const refreshMetadata=legacyTitle||contaminated
 return {
  ...base,
  ...saved,
  title:refreshMetadata?base.title:(typeof saved.title==='string'?saved.title:base.title),
  description:refreshMetadata?base.description:(typeof saved.description==='string'?saved.description:base.description),
  tags:refreshMetadata?base.tags:(Array.isArray(saved.tags)?saved.tags.join(', '):(typeof saved.tags==='string'?saved.tags:base.tags)),
  filename:refreshMetadata?base.filename:(typeof saved.filename==='string'?saved.filename:base.filename),
  publish_date_et:schedule.date,
  publish_time_et:schedule.time,
  publish_at:scheduleAt,
  publish_schedule:scheduleAt?'Scheduled for '+formatZoned(scheduleAt,'America/New_York')+' (ET)':'Belum dijadwalkan',
  thumbnail_prompt:(refreshMetadata||isLegacyPlainThumbnail)?base.thumbnail_prompt:(savedThumbnail||base.thumbnail_prompt),
  thumbnail_path:(refreshMetadata||isLegacyPlainThumbnail)?'':(typeof saved.thumbnail_path==='string'?saved.thumbnail_path:''),
  thumbnail_filename:(refreshMetadata||isLegacyPlainThumbnail)?'':(typeof saved.thumbnail_filename==='string'?saved.thumbnail_filename:''),
  visibility:saved.visibility==='private'?'public':(saved.visibility||base.visibility)
 }
}
function ReadyVideosPage() {
 const [videos,setVideos]=useState<ReadyVideo[]>([])
 const [drafts,setDrafts]=useState<Record<string,YouTubeDraft>>({})
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [saving,setSaving]=useState<string|null>(null)
 const [feedback,setFeedback]=useState<Record<string,string>>({})
 const [thumbnailUrls,setThumbnailUrls]=useState<Record<string,string>>({})
 const [thumbnailBusy,setThumbnailBusy]=useState<Record<string,boolean>>({})
 const [thumbnailFeedback,setThumbnailFeedback]=useState<Record<string,string>>({})
 const [youtubeUploadBusy,setYoutubeUploadBusy]=useState<Record<string,boolean>>({})
 const [youtubeUploadFeedback,setYoutubeUploadFeedback]=useState<Record<string,string>>({})
 const [thumbnailApplyBusy,setThumbnailApplyBusy]=useState<Record<string,boolean>>({})
 const [deleteBusy,setDeleteBusy]=useState<Record<string,boolean>>({})
 const [deleteNotice,setDeleteNotice]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  const {data,error}=await supabase.from('productions').select('id,title,drive_file_id,created_at,target_duration_hours,output_duration_seconds,metadata').eq('status','rendered').not('drive_file_id','is',null).order('render_completed_at',{ascending:false})
  if(error){setError(error.message);setVideos([])}else{
   const rows=(data??[]) as ReadyVideo[]
   setVideos(rows)
   setDrafts(Object.fromEntries(rows.map(v=>[v.id,draftFromVideo(v,rows)])))
  }
  setLoading(false)
 },[])
 useEffect(()=>{void load()},[load])
 useEffect(()=>{
  let active=true
  async function signThumbnails(){
   if(!supabase)return
   const entries=await Promise.all(videos.map(async video=>{
    const path=video.metadata?.youtube_draft?.thumbnail_path
    if(typeof path!=='string'||!path)return [video.id,''] as const
    const {data,error}=await supabase!.storage.from('instrument-thumbnails').createSignedUrl(path,3600)
    return [video.id,error?'':(data?.signedUrl??'')] as const
   }))
   if(active)setThumbnailUrls(Object.fromEntries(entries.filter(([,url])=>url)))
  }
  if(videos.length)void signThumbnails();else setThumbnailUrls({})
  return ()=>{active=false}
 },[videos])
 const [urls,setUrls]=useState<Record<string,string>>({})
 useEffect(()=>{
  let active=true
  async function sign(){
   if(!supabase)return
   const entries=await Promise.all(videos.map(async v=>{
    const {data,error}=await supabase!.functions.invoke('drive-video',{body:{production_id:v.id}})
    return [v.id,error? '':(data?.stream_url??'')] as const
   }))
   if(active)setUrls(Object.fromEntries(entries))
  }
  if(videos.length)void sign();else setUrls({})
  return ()=>{active=false}
 },[videos])
 async function uploadThumbnail(video:ReadyVideo,file:File){
  if(!supabase)return
  const allowedTypes=['image/jpeg','image/png']
  if(!allowedTypes.includes(file.type)){
   setThumbnailFeedback(prev=>({...prev,[video.id]:'Format thumbnail YouTube harus JPG atau PNG.'}))
   return
  }
  if(file.size>10*1024*1024){
   setThumbnailFeedback(prev=>({...prev,[video.id]:'Ukuran thumbnail maksimal 10 MB.'}))
   return
  }
  setThumbnailBusy(prev=>({...prev,[video.id]:true}))
  setThumbnailFeedback(prev=>({...prev,[video.id]:''}))
  try{
   const {data:userData,error:userError}=await supabase.auth.getUser()
   if(userError||!userData.user)throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
   const extension=file.type==='image/png'?'png':'jpg'
   const path=userData.user.id+'/'+video.id+'/thumbnail.'+extension
   const {error:uploadError}=await supabase.storage.from('instrument-thumbnails').upload(path,file,{contentType:file.type,cacheControl:'3600',upsert:true})
   if(uploadError)throw uploadError
   const currentDraft=drafts[video.id]??draftFromVideo(video)
   const nextDraft={...currentDraft,thumbnail_path:path,thumbnail_filename:file.name}
   const nextMetadata={
    ...(video.metadata??{}),
    youtube_draft:{
     ...nextDraft,
     tags:nextDraft.tags.split(',').map(tag=>tag.trim()).filter(Boolean),
     saved_at:new Date().toISOString(),
     status:'draft'
    }
   }
   const {error:saveError}=await supabase.from('productions').update({metadata:nextMetadata}).eq('id',video.id).select('id').single()
   if(saveError)throw new Error('Thumbnail sudah terunggah, tetapi metadata belum tersimpan: '+saveError.message+' Silakan unggah ulang untuk mencoba menyimpan.')
   const oldPath=video.metadata?.youtube_draft?.thumbnail_path
   video.metadata=nextMetadata
   setVideos(prev=>prev.map(item=>item.id===video.id?{...item,metadata:nextMetadata}:item))
   setDrafts(prev=>({...prev,[video.id]:nextDraft}))
   const {data:signed,error:signedError}=await supabase.storage.from('instrument-thumbnails').createSignedUrl(path,3600)
   if(!signedError&&signed?.signedUrl)setThumbnailUrls(prev=>({...prev,[video.id]:signed.signedUrl}))
   if(typeof oldPath==='string'&&oldPath&&oldPath!==path)await supabase.storage.from('instrument-thumbnails').remove([oldPath])
   setThumbnailFeedback(prev=>({...prev,[video.id]:'Thumbnail berhasil diunggah dan tersimpan.'}))
  }catch(error){
   setThumbnailFeedback(prev=>({...prev,[video.id]:'Gagal upload thumbnail: '+(error instanceof Error?error.message:String(error))}))
  }finally{
   setThumbnailBusy(prev=>({...prev,[video.id]:false}))
  }
 }
 async function uploadToYouTube(video:ReadyVideo){
  if(!supabase)return
  const draft=drafts[video.id]??draftFromVideo(video)
  const currentUpload=video.metadata?.youtube_upload
  if(currentUpload?.status==='uploading'||currentUpload?.status==='uploaded'||currentUpload?.status==='failed'){
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:currentUpload.status==='failed'?'Upload sebelumnya gagal. Hentikan dulu dan periksa penyebabnya sebelum mencoba lagi.':'Video ini sudah memiliki proses upload atau ID YouTube.'}))
   return
  }
  const hasScheduleDate=Boolean(draft.publish_date_et)
  const scheduledAt=hasScheduleDate?zonedInputToISO(draft.publish_date_et,draft.publish_time_et):null
  if(hasScheduleDate&&!scheduledAt){setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Tanggal/jam New York tidak valid atau berada pada jam perubahan daylight saving time. Pilih waktu lain.'}));return}
  if(scheduledAt&&new Date(scheduledAt).getTime()<=Date.now()){setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Jadwal tayang harus berada di masa depan menurut waktu New York.'}));return}
  if(!draft.thumbnail_path){setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Upload thumbnail JPG/PNG terlebih dahulu agar thumbnail ikut dipasang otomatis.'}));return}
  const thumbnailExtension=draft.thumbnail_path.toLowerCase().split('.').pop()||''
  if(!['jpg','jpeg','png'].includes(thumbnailExtension)){setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Ganti thumbnail menjadi JPG atau PNG agar bisa dipasang ke YouTube.'}));return}
  setYoutubeUploadBusy(prev=>({...prev,[video.id]:true}))
  setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Menyimpan metadata dan memulai upload ke YouTube…'}))
  try{
   const nextMetadata={
    ...(video.metadata??{}),
    youtube_draft:{
     ...draft,
     publish_at:scheduledAt,
     tags:draft.tags.split(',').map(tag=>tag.trim()).filter(Boolean),
     saved_at:new Date().toISOString(),
     status:'ready'
    }
   }
   const {error:saveError}=await supabase.from('productions').update({metadata:nextMetadata}).eq('id',video.id).select('id').single()
   if(saveError)throw new Error('Metadata belum tersimpan: '+saveError.message)
   const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
   const accessToken=sessionData.session?.access_token
   if(sessionError||!accessToken)throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
   const response=await fetch(YOUTUBE_OAUTH_API+'/youtube/upload',{method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},body:JSON.stringify({production_id:video.id})})
   const body=await response.json().catch(()=>({}))
   if(!response.ok&&response.status!==202)throw new Error(body.error||'Layanan upload YouTube menolak permintaan.')
   video.metadata=nextMetadata
   setVideos(prev=>prev.map(item=>item.id===video.id?{...item,metadata:nextMetadata}:item))
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Upload sedang berjalan di server. Jangan mulai upload kedua…'}))
   for(let attempt=0;attempt<1080;attempt++){
    await new Promise(resolve=>setTimeout(resolve,10000))
    const statusResponse=await fetch(YOUTUBE_OAUTH_API+'/youtube/upload/status?production_id='+encodeURIComponent(video.id),{headers:{Authorization:'Bearer '+accessToken}})
    const statusBody=await statusResponse.json().catch(()=>({}))
    if(!statusResponse.ok)throw new Error(statusBody.error||'Gagal memeriksa status upload.')
    const upload=statusBody.youtube_upload??{}
    if(upload.status==='uploaded'){
     const savedMetadata={...nextMetadata,youtube_upload:upload}
     setVideos(prev=>prev.map(item=>item.id===video.id?{...item,metadata:savedMetadata}:item))
     let scheduleNoteSaved=false
     if(typeof upload.scheduled_publish_at==='string'&&upload.scheduled_publish_at&&upload.privacy_status==='private'){
      const {data:userData,error:userError}=await supabase.auth.getUser()
      if(!userError&&userData.user){
       const {error:noteError}=await supabase.from('youtube_schedule_notes').upsert({user_id:userData.user.id,production_id:video.id,youtube_video_id:upload.video_id,youtube_url:upload.video_url||('https://www.youtube.com/watch?v='+upload.video_id),title:upload.title||draft.title,publish_at:upload.scheduled_publish_at,timezone:'America/New_York',privacy_status:upload.privacy_status},{onConflict:'user_id,production_id'})
       scheduleNoteSaved=!noteError
       if(noteError)console.error('Schedule note save failed',noteError.message)
      }
     }
     const uploadMessage=upload.thumbnail_status==='applied'?'Video berhasil diunggah dan thumbnail berhasil dipasang di YouTube.':upload.thumbnail_status==='failed'?'Video berhasil diunggah, tetapi thumbnail gagal dipasang: '+(upload.thumbnail_error||'Periksa dan pasang ulang thumbnail.'):'Video berhasil diunggah.'
     const scheduleMessage=scheduledAt?(scheduleNoteSaved?' Catatan jadwal ET/WIB tersimpan.':' YouTube menerima upload, tetapi catatan jadwal belum tersimpan atau belum dikonfirmasi oleh YouTube.') : ''
     setYoutubeUploadFeedback(prev=>({...prev,[video.id]:uploadMessage+scheduleMessage}))
     break
    }
    if(upload.status==='failed'){
     setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Upload gagal dan dihentikan. Penyebab: '+(upload.error||'Tidak ada rincian error. Jangan ulangi sebelum diperiksa.')}))
     break
    }
    if(attempt===1079)setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Upload masih berjalan di server. Muat ulang halaman untuk memeriksa statusnya; jangan mulai upload kedua.'}))
   }
  }catch(error){
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Gagal memulai/memeriksa upload: '+(error instanceof Error?error.message:String(error))}))
  }finally{
   setYoutubeUploadBusy(prev=>({...prev,[video.id]:false}))
  }
 }

 async function deleteUploadedProduction(video:ReadyVideo){
  if(!supabase)return
  const upload=video.metadata?.youtube_upload
  if(upload?.status!=='uploaded'||typeof upload.video_id!=='string'||!upload.video_id){
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Penghapusan ditolak: status upload YouTube belum terkonfirmasi.'}))
   return
  }
  const confirmed=window.confirm('HAPUS SEMUA DATA PRODUKSI INI?\n\nFile MP4 Google Drive, audio, video latar, thumbnail, metadata produksi, arsip, dan catatan jadwal akan dihapus permanen.\n\nVideo YouTube '+upload.video_id+' TIDAK akan dihapus dan tetap ada di channel.\n\nLanjutkan?')
  if(!confirmed)return
  setDeleteBusy(prev=>({...prev,[video.id]:true}))
  setDeleteNotice('')
  setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Menghapus file Google Drive dan seluruh data produksi…'}))
  try{
   const {data:sessionData,error:sessionError}=await supabase.auth.getSession()
   const token=sessionData.session?.access_token
   if(sessionError||!token)throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
   const response=await fetch(YOUTUBE_OAUTH_API+'/youtube/production/delete',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({production_id:video.id})})
   const body=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(body.error||'Server gagal menghapus data produksi.')
   setDeleteNotice('Data produksi “'+video.title+'” berhasil dihapus. File Google Drive dan aset produksi sudah dibersihkan; video YouTube '+upload.video_id+' tetap aman.')
   await load()
  }catch(error){
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Penghapusan belum tuntas: '+(error instanceof Error?error.message:String(error))+'. Periksa lalu coba lagi.'}))
  }finally{
   setDeleteBusy(prev=>({...prev,[video.id]:false}))
  }
 }
 async function reapplyYoutubeThumbnail(video:ReadyVideo){
  if(!supabase)return
  setThumbnailApplyBusy(prev=>({...prev,[video.id]:true}))
  setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Memasang thumbnail ke video YouTube…'}))
  try{
   const {data,error}=await supabase.auth.getSession()
   const token=data.session?.access_token
   if(error||!token)throw new Error('Sesi login tidak tersedia.')
   const response=await fetch(YOUTUBE_OAUTH_API+'/youtube/thumbnail/set',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({production_id:video.id})})
   const body=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(body.error||'YouTube gagal memasang thumbnail.')
   const nextMetadata={...(video.metadata??{}),youtube_upload:{...(video.metadata?.youtube_upload??{}),thumbnail_status:'applied',thumbnail_error:null,thumbnail_applied_at:new Date().toISOString()}}
   setVideos(prev=>prev.map(item=>item.id===video.id?{...item,metadata:nextMetadata}:item))
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Thumbnail berhasil dipasang ke video YouTube.'}))
  }catch(error){
   setYoutubeUploadFeedback(prev=>({...prev,[video.id]:'Gagal memasang thumbnail: '+(error instanceof Error?error.message:String(error))}))
  }finally{
   setThumbnailApplyBusy(prev=>({...prev,[video.id]:false}))
  }
 }
 function changeDraft(id:string,key:keyof YouTubeDraft,value:string){
  setDrafts(prev=>{
   const current=prev[id]??defaultYouTubeDraft()
   const next={...current,[key]:value}
   if(key==='publish_date_et'||key==='publish_time_et'){
    next.publish_at=zonedInputToISO(next.publish_date_et,next.publish_time_et)
    next.publish_schedule=next.publish_at?'Scheduled for '+formatZoned(next.publish_at,'America/New_York')+' (ET)':'Belum dijadwalkan'
   }
   return {...prev,[id]:next}
  })
  setFeedback(prev=>({...prev,[id]:''}))
 }
 async function saveDraft(video:ReadyVideo){
  if(!supabase)return
  const draft=drafts[video.id]
  if(!draft)return
  const hasScheduleDate=Boolean(draft.publish_date_et)
  const scheduledAt=hasScheduleDate?zonedInputToISO(draft.publish_date_et,draft.publish_time_et):null
  if(hasScheduleDate&&!scheduledAt){setFeedback(prev=>({...prev,[video.id]:'Tanggal/jam New York tidak valid atau berada pada jam perubahan daylight saving time.'}));return}
  if(scheduledAt&&new Date(scheduledAt).getTime()<=Date.now()){setFeedback(prev=>({...prev,[video.id]:'Jadwal tayang harus berada di masa depan menurut waktu New York.'}));return}
  const savedDraft={...draft,publish_at:scheduledAt}
  setSaving(video.id);setFeedback(prev=>({...prev,[video.id]:''}))
  const nextMetadata={
   ...(video.metadata??{}),
   youtube_draft:{
    ...savedDraft,
    tags:draft.tags.split(',').map(tag=>tag.trim()).filter(Boolean),
    saved_at:new Date().toISOString(),
    status:'draft'
   }
  }
  const {error}=await supabase.from('productions').update({metadata:nextMetadata}).eq('id',video.id).select('id').single()
  if(error)setFeedback(prev=>({...prev,[video.id]:'Gagal menyimpan: '+error.message}))
  else{
   video.metadata=nextMetadata
   setFeedback(prev=>({...prev,[video.id]:'Metadata berhasil disimpan. Belum ada upload ke YouTube.'}))
  }
  setSaving(null)
 }
 const inputStyle:React.CSSProperties={width:'100%',border:'1px solid #303b55',borderRadius:8,background:'#0b1221',color:'#edf1fb',padding:11,font:'inherit',fontSize:12,outline:'none'}
 const textareaStyle:React.CSSProperties={...inputStyle,minHeight:105,resize:'vertical',lineHeight:1.6}
 return <><div className="eyebrow">RENDER OUTPUT</div><section className="section-page-title"><div><h1>Video Jadi</h1><p className="muted">Pratinjau hasil render dan lengkapi paket metadata sebelum publikasi YouTube.</p></div><button className="icon-button refresh" onClick={()=>void load()} title="Muat ulang"><RefreshCw size={17}/></button></section>{error&&<p className="error">{error}</p>}{deleteNotice&&<p className="success form-feedback"><CheckCircle2 size={16}/>{deleteNotice}</p>}{loading?<p className="muted">Memuat video…</p>:videos.length===0?<div className="placeholder-panel"><div className="placeholder-symbol"><Film size={26}/></div><h2>Belum ada video jadi</h2><p>Video yang berhasil dirender dan disimpan secara privat ke Google Drive akan muncul di halaman ini.</p><span className="pill">Menunggu hasil render</span></div>:<div className="ready-video-grid">{videos.map(v=>{
  const d=drafts[v.id]??defaultYouTubeDraft()
  const isTest=Boolean(v.metadata?.test_duration_minutes)
  const thumbnailExtension=d.thumbnail_path.toLowerCase().split('.').pop()||''
  const thumbnailCompatible=['jpg','jpeg','png'].includes(thumbnailExtension)
  return <article className="ready-video-card ready-video-card-expanded" key={v.id}>
   {urls[v.id]?<video controls preload="metadata" src={urls[v.id]}/>:<div className="video-loading">Mempersiapkan pratinjau…</div>}
   <div className="ready-video-copy"><b>{v.title}</b><span>{Math.round((v.output_duration_seconds??v.target_duration_hours*3600)/60)} menit · {new Date(v.created_at).toLocaleString('id-ID')}</span>
    {isTest&&<div className="metadata-warning"><b>Video uji</b><span>Ini hasil tes render/RAM. Tinjau audio dan visual sebelum menjadikannya video publik.</span></div>}
   </div>
   <div className="youtube-metadata-editor">
    <div className="metadata-heading"><div><b>Metadata YouTube</b><span>Siapkan judul, deskripsi, tag, thumbnail, dan pengaturan publikasi.</span></div><span className="metadata-draft-pill">DRAFT</span></div>
    <label className="metadata-field">Judul YouTube<input style={inputStyle} maxLength={100} value={d.title} onChange={e=>changeDraft(v.id,'title',e.target.value)}/><small>{d.title.length}/100 karakter</small></label>
    <label className="metadata-field">Deskripsi<textarea style={textareaStyle} rows={9} value={d.description} onChange={e=>changeDraft(v.id,'description',e.target.value)}/></label>
    <label className="metadata-field">Tags / keywords<textarea style={{...textareaStyle,minHeight:75}} rows={3} value={d.tags} onChange={e=>changeDraft(v.id,'tags',e.target.value)} placeholder="Pisahkan tag dengan koma"/></label>
    <label className="metadata-field">Hashtag<input style={inputStyle} value={d.hashtags} onChange={e=>changeDraft(v.id,'hashtags',e.target.value)}/></label>
    <label className="metadata-field">Playlist otomatis<input style={inputStyle} value={d.playlist} readOnly/><small>Dipilih dari playlist yang sudah ada di channel setelah video berhasil diunggah.</small></label>
    <label className="metadata-field">Prompt thumbnail Google Flow<textarea style={textareaStyle} rows={5} value={d.thumbnail_prompt} onChange={e=>changeDraft(v.id,'thumbnail_prompt',e.target.value)}/></label>
    <div className="thumbnail-manager">
     <div className="thumbnail-manager-heading"><b>Thumbnail YouTube</b><span>JPG atau PNG · Maksimal 10 MB</span></div>
     {thumbnailUrls[v.id]?<img className="thumbnail-preview" src={thumbnailUrls[v.id]} alt={'Thumbnail '+v.title}/>:<div className="thumbnail-empty"><ImagePlus size={25}/><span>Belum ada thumbnail yang diunggah</span></div>}
     <label className={'thumbnail-upload-button'+(thumbnailBusy[v.id]?' disabled':'')}>
      <ImagePlus size={16}/><span>{thumbnailBusy[v.id]?'Mengunggah thumbnail…':d.thumbnail_path?'Ganti Thumbnail':'Upload Thumbnail'}</span>
      <input type="file" accept="image/jpeg,image/png" disabled={Boolean(thumbnailBusy[v.id])} onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void uploadThumbnail(v,file);e.currentTarget.value=''}}/>
     </label>
     {d.thumbnail_filename&&<small className="thumbnail-filename">File: {d.thumbnail_filename}</small>}
     {thumbnailFeedback[v.id]&&<p className={thumbnailFeedback[v.id].startsWith('Gagal')?'error':'success'}>{thumbnailFeedback[v.id]}</p>}
    </div>
    <div className="metadata-settings-grid">
     <label className="metadata-field">Kategori<select style={inputStyle} value={d.category} onChange={e=>changeDraft(v.id,'category',e.target.value)}><option>Music</option><option>Entertainment</option><option>People & Blogs</option></select></label>
     <label className="metadata-field">Bahasa<select style={inputStyle} value={d.language} onChange={e=>changeDraft(v.id,'language',e.target.value)}><option>English</option><option>Indonesian</option></select></label>
     <label className="metadata-field">Audiens<select style={inputStyle} value={d.audience} onChange={e=>changeDraft(v.id,'audience',e.target.value)}><option value="not_made_for_kids">Not made for kids</option><option value="made_for_kids">Made for kids</option></select></label>
     <label className="metadata-field">Visibilitas<select style={inputStyle} value={d.visibility} onChange={e=>changeDraft(v.id,'visibility',e.target.value)}><option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private (manual)</option></select></label>
    </div>
    <section className="publish-schedule-card"><div className="publish-schedule-title"><b>Jadwal tayang YouTube</b><span>Zona waktu acuan: Eastern Time · America/New_York</span></div><div className="metadata-settings-grid"><label className="metadata-field">Tanggal tayang (New York)<input style={inputStyle} type="date" value={d.publish_date_et} onChange={e=>changeDraft(v.id,'publish_date_et',e.target.value)}/></label><label className="metadata-field">Jam tayang (ET)<input style={inputStyle} type="time" value={d.publish_time_et} onChange={e=>changeDraft(v.id,'publish_time_et',e.target.value)}/></label></div>{d.publish_date_et&&!d.publish_at&&<small className="row-error">Waktu ini tidak valid pada zona New York. Periksa tanggal/jam, termasuk perubahan daylight saving time.</small>}{d.publish_at&&<small className="schedule-note">Video akan diunggah sebagai Private terjadwal dan otomatis tayang pada waktu yang dipilih.</small>}</section>
    <label className="metadata-field">Nama file YouTube<input style={inputStyle} value={d.filename} onChange={e=>changeDraft(v.id,'filename',e.target.value)}/></label>
    <div className="metadata-footer"><span>Metadata tersimpan di Supabase. Thumbnail akan dipasang otomatis setelah YouTube memberi ID video.</span><button className="primary" disabled={saving===v.id} onClick={()=>void saveDraft(v)}>{saving===v.id?'Menyimpan…':'Simpan metadata'}</button></div>
    {feedback[v.id]&&<p className={feedback[v.id].startsWith('Gagal')?'error':'success'}>{feedback[v.id]}</p>}
    {v.metadata?.youtube_upload?.status==='uploaded'?<div className="youtube-upload-panel"><p className="success">Video sudah diunggah ke YouTube.</p><a href={v.metadata.youtube_upload.video_url||('https://www.youtube.com/watch?v='+v.metadata.youtube_upload.video_id)} target="_blank" rel="noreferrer">Buka video YouTube ↗</a><button className="primary" disabled={Boolean(thumbnailApplyBusy[v.id])} onClick={()=>void reapplyYoutubeThumbnail(v)}>{thumbnailApplyBusy[v.id]?'Memasang thumbnail…':v.metadata.youtube_upload.thumbnail_status==='applied'?'Perbarui thumbnail di YouTube':'Pasang thumbnail di YouTube'}</button><button type="button" className="danger-button" disabled={Boolean(deleteBusy[v.id])} onClick={()=>void deleteUploadedProduction(v)}>{deleteBusy[v.id]?'Menghapus semua data…':'Hapus semua data produksi'}</button><small>File Google Drive dan aset produksi akan dihapus. Video di YouTube tetap aman.</small></div>:v.metadata?.youtube_upload?.status==='uploading'?<div className="youtube-upload-panel"><span className="pill">Upload sedang berjalan</span><p>Jangan klik upload lagi. Status akan tersimpan di server.</p></div>:v.metadata?.youtube_upload?.status==='failed'?<div className="youtube-upload-panel"><button className="primary" disabled>{'Upload video + thumbnail ke YouTube'}</button><p className="error">Upload terkunci sementara karena percobaan sebelumnya gagal. Izin playlist harus diverifikasi dan status gagal dipulihkan sebelum tombol dapat digunakan.</p>{!d.thumbnail_path&&<small>Thumbnail JPG/PNG juga belum tersedia. Unggah thumbnail terlebih dahulu.</small>}</div>:<div className="youtube-upload-panel"><button className="primary" disabled={Boolean(youtubeUploadBusy[v.id])||isTest||!d.thumbnail_path||!thumbnailCompatible} onClick={()=>void uploadToYouTube(v)}>{youtubeUploadBusy[v.id]?'Memproses upload…':'Upload video + thumbnail ke YouTube'}</button>{isTest&&<small>Video uji tidak dapat diunggah ke channel.</small>}{!d.thumbnail_path&&<small>Upload thumbnail JPG/PNG terlebih dahulu.</small>}{d.thumbnail_path&&!thumbnailCompatible&&<small>Ganti thumbnail WEBP menjadi JPG/PNG.</small>}</div>}
    {youtubeUploadFeedback[v.id]&&<p className={youtubeUploadFeedback[v.id].startsWith('Gagal')||youtubeUploadFeedback[v.id].startsWith('Upload gagal')||youtubeUploadFeedback[v.id].includes('catatan jadwal belum')?'error':'success'}>{youtubeUploadFeedback[v.id]}</p>}
   </div>
  </article>
 })}</div>}</>
}
const YOUTUBE_OAUTH_API = 'https://youtube-oauth-production.up.railway.app'
type YouTubeConnection = { connected:boolean; channel_id?:string; channel_title?:string; connected_at?:string; granted_scopes?:string[] }
function SettingsPage({onOpenYouTube}:{onOpenYouTube:()=>void}) {
 return <><div className="eyebrow">WORKSPACE SETTINGS</div><section className="section-page-title"><div><h1>Pengaturan</h1><p className="muted">Kelola koneksi layanan dan konfigurasi Instrument Studio.</p></div><span className="page-icon"><Settings size={24}/></span></section><section className="placeholder-panel"><div className="placeholder-symbol"><Youtube size={26}/></div><h2>Integrasi YouTube</h2><p>Kelola koneksi akun Google, periksa status channel Stillora Ambient, dan hubungkan ulang izin YouTube.</p><button className="primary" onClick={onOpenYouTube}>Buka Pengaturan Channel YouTube</button></section></>
}

function YouTubeChannelPage({user}:{user:User}) {
 const [connection,setConnection]=useState<YouTubeConnection>({connected:false})
 const [loading,setLoading]=useState(true)
 const [connecting,setConnecting]=useState(false)
 const [error,setError]=useState('')
 const [notice,setNotice]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  try{
   const {data,error:sessionError}=await supabase.auth.getSession()
   if(sessionError||!data.session?.access_token)throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
   const response=await fetch(YOUTUBE_OAUTH_API+'/youtube/status',{headers:{Authorization:'Bearer '+data.session.access_token}})
   const body=await response.json()
   if(!response.ok)throw new Error(body.error||'Gagal memeriksa koneksi YouTube.')
   setConnection(body as YouTubeConnection)
  }catch(err){setError(err instanceof Error?err.message:'Gagal memeriksa koneksi YouTube.')}
  finally{setLoading(false)}
 },[])
 useEffect(()=>{
  void load()
  const refresh=()=>void load()
  window.addEventListener('focus',refresh)
  return ()=>window.removeEventListener('focus',refresh)
 },[load])
 async function connect(){
  if(!supabase)return
  setConnecting(true);setError('');setNotice('')
  try{
   const {data,error:sessionError}=await supabase.auth.getSession()
   if(sessionError||!data.session?.access_token)throw new Error('Sesi login tidak tersedia. Silakan masuk kembali.')
   const response=await fetch(YOUTUBE_OAUTH_API+'/youtube/connect',{method:'POST',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'}})
   const body=await response.json()
   if(!response.ok||!body.authorization_url)throw new Error(body.error||'Tidak dapat memulai koneksi Google.')
   window.location.assign(body.authorization_url)
  }catch(err){setError(err instanceof Error?err.message:'Gagal memulai koneksi YouTube.');setConnecting(false)}
 }
 return <><div className="eyebrow">YOUTUBE INTEGRATION</div><section className="section-page-title"><div><h1>Channel YouTube</h1><p className="muted">Hubungkan channel Stillora Ambient untuk persiapan publikasi langsung.</p></div><span className="page-icon"><Youtube size={24}/></span></section><section className="notice-panel"><div className="notice-icon"><Youtube size={20}/></div><div><b>{connection.connected?'Channel berhasil diverifikasi':'Channel tujuan: Stillora Ambient'}</b><p>{connection.connected?'Akun Google telah memberi izin upload dan akses baca channel.':'Channel yang akan dihubungkan adalah @StilloraAmbient-1212. Pastikan saat masuk Google Anda memilih akun yang mengelola channel ini.'}</p></div><span className="pill">{loading?'Memeriksa…':connection.connected?'Terhubung':'Belum terhubung'}</span></section>{error&&<p className="error form-feedback">{error}</p>}{notice&&<p className="success form-feedback">{notice}</p>}<div className="placeholder-panel"><div className="placeholder-symbol"><Youtube size={28}/></div>{loading?<><h2>Memeriksa status koneksi…</h2><p>Instrument Studio sedang memeriksa izin channel.</p></>:connection.connected?<><h2>{connection.channel_title||'Stillora Ambient'}</h2><p>Channel ID: {connection.channel_id}</p><p>Akun aplikasi: {user.email}</p><p>Izin Google tersimpan secara terenkripsi. Upload otomatis belum diaktifkan sampai alur upload langsung selesai diuji.</p><span className="pill">OAuth terverifikasi</span><p><a href="https://www.youtube.com/channel/UCMCGxDr4kJg-YyXhF4V5rCQ" target="_blank" rel="noreferrer">Buka channel Stillora Ambient ↗</a></p><button className="primary" onClick={()=>void connect()} disabled={connecting}>{connecting?'Membuka Google…':'Hubungkan Ulang Google'}</button><p className="tiny">Gunakan tombol ini untuk memilih akun Google kembali atau memperbarui izin akses YouTube. Pastikan memilih akun pengelola Stillora Ambient.</p></>:<><h2>Hubungkan Stillora Ambient</h2><p>Google akan meminta persetujuan untuk mengidentifikasi channel dan mengunggah video. Password Google tidak pernah diminta oleh Instrument Studio.</p><ul><li>Channel harus cocok dengan Stillora Ambient.</li><li>Izin hanya untuk membaca identitas channel dan mengunggah video.</li><li>Token disimpan terenkripsi di server, bukan di browser atau GitHub.</li><li>Google Drive dan token lamanya tetap tidak diubah.</li></ul><button className="primary" onClick={()=>void connect()} disabled={connecting}>{connecting?'Membuka Google…':'Hubungkan dengan Google'}</button></>}</div><div className="info-note"><b>Catatan keamanan</b><p>Setelah Anda menyetujui akses Google, halaman konfirmasi akan kembali ke aplikasi. Koneksi baru dianggap aktif jika nama dan ID channel cocok dengan Stillora Ambient.</p></div></>
}

function FilePicker({icon,title,hint,file,accept,onPick}:{icon:React.ReactNode;title:string;hint:string;file:File|null;accept:string;onPick:(file:File|null)=>void}) {
 return <label className="file-picker"><input type="file" accept={accept} onChange={e=>onPick(e.target.files?.[0]??null)}/><span className="file-picker-icon">{icon}</span><b>{title}</b><small>{hint}</small>{file?<span className="picked-file"><CheckCircle2 size={14}/>{file.name} · {formatBytes(file.size)}</span>:<span className="choose-file"><CloudUpload size={15}/> Pilih file</span>}</label>
}
function formatBytes(n:number){if(n<1024*1024)return (n/1024).toFixed(0)+' KB';return (n/1024/1024/1024>=1?(n/1024/1024/1024).toFixed(2)+' GB':(n/1024/1024).toFixed(1)+' MB')}

type YouTubeScheduleNote = { id:string; production_id:string|null; youtube_video_id:string; youtube_url:string; title:string; publish_at:string; timezone:string; privacy_status:string; created_at:string }
type YouTubeUploadNote = { id:string; production_id:string|null; youtube_video_id:string; youtube_url:string; title:string; uploaded_at:string; created_at:string }
type UnifiedYouTubeNote = { id:string; youtube_video_id:string; youtube_url:string; title:string; uploaded_at:string|null; publish_at:string|null; privacy_status:string|null; kind:'uploaded'|'scheduled'|'uploaded_and_scheduled' }
function ScheduleNotesPage({user}:{user:User}) {
 const [items,setItems]=useState<UnifiedYouTubeNote[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const load=useCallback(async()=>{
  if(!supabase)return
  setLoading(true);setError('')
  const [uploads,schedules]=await Promise.all([
   supabase.from('youtube_archives').select('id,production_id,youtube_video_id,youtube_url,title,uploaded_at,created_at').eq('user_id',user.id).order('uploaded_at',{ascending:false}),
   supabase.from('youtube_schedule_notes').select('id,production_id,youtube_video_id,youtube_url,title,publish_at,timezone,privacy_status,created_at').eq('user_id',user.id).order('publish_at',{ascending:true})
  ])
  if(uploads.error||schedules.error){setError('Gagal memuat catatan YouTube: '+(uploads.error?.message||schedules.error?.message));setLoading(false);return}
  const merged=new Map<string,UnifiedYouTubeNote>()
  for(const row of (uploads.data??[]) as YouTubeUploadNote[]) merged.set(row.youtube_video_id,{id:'upload-'+row.id,youtube_video_id:row.youtube_video_id,youtube_url:row.youtube_url,title:row.title,uploaded_at:row.uploaded_at,publish_at:null,privacy_status:null,kind:'uploaded'})
  for(const row of (schedules.data??[]) as YouTubeScheduleNote[]){
   const existing=merged.get(row.youtube_video_id)
   merged.set(row.youtube_video_id,{id:existing?.id??'schedule-'+row.id,youtube_video_id:row.youtube_video_id,youtube_url:row.youtube_url,title:row.title||existing?.title||'Video YouTube',uploaded_at:existing?.uploaded_at??null,publish_at:row.publish_at,privacy_status:row.privacy_status,kind:existing?'uploaded_and_scheduled':'scheduled'})
  }
  setItems(Array.from(merged.values()).sort((a,b)=>new Date(b.uploaded_at||b.publish_at||0).getTime()-new Date(a.uploaded_at||a.publish_at||0).getTime()))
  setLoading(false)
 },[user.id])
 useEffect(()=>{void load()},[load])
 return <><div className="eyebrow">YOUTUBE PUBLISHING RECORDS</div><section className="section-page-title"><div><h1>Catatan YouTube</h1><p className="muted">Semua video yang berhasil diunggah dan jadwal tayang yang dikonfirmasi YouTube.</p></div><button className="icon-button refresh" onClick={()=>void load()} title="Muat ulang"><RefreshCw size={17}/></button></section><section className="notice-panel"><div className="notice-icon"><CalendarClock size={19}/></div><div><b>Waktu internasional dan Indonesia</b><p>Waktu New York (ET) otomatis menyesuaikan EST/EDT. Waktu Indonesia menggunakan WIB (Asia/Jakarta), termasuk jika tanggalnya berbeda.</p></div><span className="pill">ET + WIB</span></section>{error&&<p className="error form-feedback">{error}</p>}{loading?<p className="muted">Memuat catatan YouTube…</p>:items.length===0?<div className="empty-state"><CalendarClock size={26}/><b>Belum ada video tercatat</b><span>Catatan akan muncul otomatis setelah upload berhasil atau jadwal tayang dikonfirmasi YouTube.</span></div>:<section className="schedule-notes-list"><div className="schedule-notes-header"><span>No.</span><span>Judul video</span><span>Waktu internasional · New York</span><span>Waktu Indonesia · WIB</span><span>Video</span></div>{items.map((item,index)=>{const moment=item.publish_at||item.uploaded_at;return <article className="schedule-note-row" key={item.id}><span className="schedule-note-index">{index+1}</span><div className="schedule-note-title"><b>{item.title}</b><small>{item.youtube_video_id}</small><small className="schedule-status">{item.kind==='scheduled'?'Terjadwal di YouTube':item.kind==='uploaded_and_scheduled'?'Sudah diunggah · memiliki jadwal tayang':'Berhasil diunggah ke YouTube'}</small>{item.uploaded_at&&item.publish_at&&<small>Upload: {formatZoned(item.uploaded_at,'Asia/Jakarta')}</small>}</div><div className="schedule-note-time"><small>{item.publish_at?'Jadwal tayang · ET':'Waktu upload · ET'}</small><b>{formatZoned(moment,'America/New_York')}</b></div><div className="schedule-note-time"><small>{item.publish_at?'Jadwal tayang · WIB':'Waktu upload · WIB'}</small><b>{formatZoned(moment,'Asia/Jakarta')}</b></div><a className="schedule-video-link" href={item.youtube_url} target="_blank" rel="noreferrer">Buka ↗</a></article>})}</section>}</>
}

function ToolsPage() {
 const [file,setFile]=useState<File|null>(null)
 const [url,setUrl]=useState('')
 const [duration,setDuration]=useState<number|null>(null)
 const [error,setError]=useState('')
 useEffect(()=>{
  if(!file){setUrl('');setDuration(null);return}
  const nextUrl=URL.createObjectURL(file)
  setUrl(nextUrl)
  return ()=>URL.revokeObjectURL(nextUrl)
 },[file])
 function chooseFile(next:File|null){
  setError('')
  if(next&&!next.type.startsWith('video/')){setError('Pilih file video yang valid.');return}
  setFile(next)
 }
 return <><div className="eyebrow">TOOLS WORKSPACE</div><section className="section-page-title"><div><h1>Alat Bantu</h1><p className="muted">Kumpulan alat pemeriksaan sebelum video masuk ke proses produksi.</p></div><span className="page-icon"><Repeat2 size={24}/></span></section><section className="notice-panel"><div className="notice-icon"><Repeat2 size={20}/></div><div><b>Tes Looping</b><p>Periksa apakah video latar dapat diputar berulang tanpa sambungan yang mengganggu.</p></div><span className="pill">Alat tersedia</span></section><div className="production-layout"><section className="production-form"><div className="form-heading"><div><h2>Uji sambungan video</h2><p>Pilih video pendek dari Google Flow. Video diputar berulang agar titik akhir dan awalnya mudah diperiksa.</p></div><span className="pill">Loop test</span></div><label className="file-picker"><input type="file" accept="video/*,.mp4,.mov,.webm,.mkv" onChange={e=>chooseFile(e.target.files?.[0]??null)}/><span className="file-picker-icon"><FileVideo size={22}/></span><b>{file?file.name:'Pilih video untuk dites'}</b><small>MP4, MOV, WEBM, atau MKV · File diproses langsung di browser, tidak diunggah ke server.</small><span className="choose-file"><CloudUpload size={15}/> Pilih video</span></label>{error&&<p className="error form-feedback">{error}</p>}{url&&<div className="loop-test-preview"><video key={url} src={url} controls loop playsInline onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:null)} style={{width:'100%',maxHeight:420,borderRadius:14,background:'#080d16'}}/><div className="metadata-settings-grid"><div className="metadata-field"><small>Durasi klip</small><b>{duration===null?'Membaca…':duration.toFixed(2)+' detik'}</b></div><div className="metadata-field"><small>Mode pengujian</small><b>Putar berulang</b></div></div><p className="tiny">Biarkan video berjalan melewati beberapa putaran. Perhatikan saat kembali dari frame terakhir ke frame pertama: apakah ada loncatan gambar, perubahan cahaya, atau gerakan yang tersentak?</p><button type="button" className="secondary" onClick={()=>{setFile(null);setError('')}}>Hapus video uji</button></div>}</section><aside className="production-info"><div className="info-icon"><CheckCircle2 size={22}/></div><h3>Cara memeriksa</h3><ul><li>Putar video minimal 5–10 kali pengulangan.</li><li>Perhatikan perubahan posisi kabut, hujan, ranting, dan cahaya.</li><li>Pastikan sambungan akhir ke awal tidak menimbulkan kedipan atau lompatan.</li><li>Jika sambungan terlihat, perbaiki prompt atau hasil Flow sebelum dipakai produksi.</li></ul><div className="info-note"><b>Privasi file</b><p>File hanya dibuka secara lokal di browser untuk pratinjau. Tes ini tidak mengunggah file ke Supabase, Google Drive, atau YouTube.</p></div></aside></div><section className="placeholder-panel"><div className="placeholder-symbol"><Sparkles size={24}/></div><h2>Alat berikutnya</h2><p>Menu ini disiapkan agar alat pemeriksaan baru bisa ditambahkan sesuai kebutuhan tanpa mengubah alur produksi utama.</p></section></>
}

function SectionPage({name}:{name:Menu}) {
 const copy:Record<Menu,{icon:typeof FolderOpen;title:string;desc:string;items:string[]}>={
 Dashboard:{icon:LayoutDashboard,title:'Dashboard',desc:'Ringkasan aktivitas workspace.',items:[]},
 'Produksi Musik':{icon:AudioLines,title:'Produksi Musik',desc:'Upload bahan produksi.',items:[]},
 'Video Jadi':{icon:Film,title:'Video Jadi',desc:'Video yang selesai dirender dan menunggu pemeriksaan metadata serta upload.',items:['Preview video','Edit judul, deskripsi, dan tag AI','Kirim ke channel YouTube']},
 Catatan:{icon:CalendarClock,title:'Catatan Tayang',desc:'Jadwal publikasi YouTube dalam waktu New York dan WIB.',items:['Tanggal dan jam ET','Tanggal dan jam WIB','URL video terjadwal']},
 'Channel YouTube':{icon:Youtube,title:'Channel YouTube',desc:'Hubungkan satu channel YouTube untuk publikasi.',items:['Satu channel aktif','OAuth 2.0','Status koneksi dan izin upload']},
 'Alat Bantu':{icon:Repeat2,title:'Alat Bantu',desc:'Tes looping video dan alat pemeriksaan produksi lainnya.',items:['Tes Looping video latar']},

 Pengaturan:{icon:Settings,title:'Pengaturan',desc:'Konfigurasi akun, layanan AI, penyimpanan, dan worker render.',items:['Status Supabase','Konfigurasi AI metadata','Status mesin FFmpeg']}}
 const data=copy[name],Icon=data.icon
 return <><div className="eyebrow">INSTRUMENT STUDIO</div><div className="section-page-title"><div><h1>{data.title}</h1><p className="muted">{data.desc}</p></div><span className="page-icon"><Icon size={24}/></span></div><div className="placeholder-panel"><div className="placeholder-symbol"><Icon size={26}/></div><h2>{name==='Channel YouTube'?'Hubungkan channel Anda':name==='Video Jadi'?'Belum ada video jadi':'Pengaturan workspace'}</h2><p>Modul ini akan diaktifkan setelah integrasi backend dan layanan terkait selesai.</p><ul>{data.items.map(x=><li key={x}>{x}</li>)}</ul><span className="pill">Tahap berikutnya</span></div></>
}
function SetupNotice(){return <main className="login-shell"><div className="login-card"><div className="brand-mark"><AudioLines size={27}/></div><div className="eyebrow">INSTRUMENT STUDIO</div><h1>Konfigurasi belum lengkap</h1><p className="muted">Tambahkan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY pada environment Cloudflare Pages atau file .env.local untuk menjalankan login.</p></div></main>}
export default App
