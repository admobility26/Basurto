mod vault;
use tauri_plugin_opener::OpenerExt;
mod media;
mod map;
mod movie;
mod course;
use tauri::{Manager, State};
use std::{sync::Mutex, time::Duration};
use serde::{Deserialize, Serialize};
use base64::{Engine, engine::general_purpose::STANDARD};
use vault::Vault;
const SERVER:&str="https://basurto.admobility26.workers.dev";
struct AppState{vault:Mutex<Vault>,client:reqwest::Client}
#[tauri::command]fn vault_status(state:State<AppState>)->Result<serde_json::Value,String>{let v=state.vault.lock().map_err(|_|"Error local")?;Ok(serde_json::json!({"exists":v.path.exists(),"unlocked":v.unlocked()}))}
#[tauri::command]fn vault_unlock(passphrase:String,state:State<AppState>)->Result<(),String>{state.vault.lock().map_err(|_|"Error local")?.unlock(passphrase)}
#[tauri::command]fn vault_read(state:State<AppState>)->Result<Option<serde_json::Value>,String>{let v=state.vault.lock().map_err(|_|"Error local")?;if !v.unlocked(){return Err("Caja local bloqueada".into())}Ok(v.contents.record.clone())}
#[tauri::command]fn vault_write(record:Option<serde_json::Value>,state:State<AppState>)->Result<(),String>{let mut v=state.vault.lock().map_err(|_|"Error local")?;if !v.unlocked(){return Err("Caja local bloqueada".into())}let old=v.contents.record.clone();v.contents.record=record;if let Err(e)=v.save(){v.contents.record=old;return Err(e)}Ok(())}
#[tauri::command]fn vault_lock(state:State<AppState>)->Result<(),String>{state.vault.lock().map_err(|_|"Error local")?.lock();Ok(())}
#[tauri::command]fn materials_key(user_id:String,state:State<AppState>)->Result<String,String>{
 let mut v=state.vault.lock().map_err(|_|"Error local")?;
 if !v.unlocked()||v.contents.record.as_ref().and_then(|r|r.pointer("/state/user/id")).and_then(|x|x.as_str())!=Some(user_id.as_str()){return Err("Identifícate en Basurto antes de abrir materiales".into())}
 if let Some(key)=v.contents.materials_keys.get(&user_id){return Ok(key.clone())}
 use rand::RngCore;let mut bytes=[0u8;32];rand::rngs::OsRng.fill_bytes(&mut bytes);let key=STANDARD.encode(bytes);v.contents.materials_keys.insert(user_id.clone(),key.clone());if let Err(e)=v.save(){v.contents.materials_keys.remove(&user_id);return Err(e)}Ok(key)
}
#[derive(Deserialize)]struct ApiInput{path:String,method:String,body:Option<String>,headers:std::collections::HashMap<String,String>}
#[derive(Serialize)]struct ApiOutput{status:u16,body:String,headers:std::collections::HashMap<String,String>}
#[tauri::command]async fn api_request(input:ApiInput,state:State<'_,AppState>)->Result<ApiOutput,String>{
 let path=input.path.split('?').next().unwrap_or("");
 if !["/api/schools/backups","/api/schools/security","/api/access-link","/api/access-accept","/api/schools/invite","/api/schools","/api/schools/manage","/api/schools/maintenance","/api/schools/subscriptions","/api/schools/logout","/api/school-enter","/api/config","/api/login","/api/logout","/api/setup","/api/recover","/api/bootstrap","/api/action","/api/incidents","/api/training","/api/training/lesson","/api/training/course","/api/training/presentation","/api/training/file","/api/training/action","/api/training/upload","/api/training/package-file"].contains(&path)||input.path.contains('#')||!matches!(input.method.as_str(),"GET"|"POST"){return Err("Solicitud no permitida".into())}
 let cookie={let v=state.vault.lock().map_err(|_|"Error local")?;if !v.unlocked(){return Err("Caja local bloqueada".into())}v.contents.cookie.clone()};
 let mut request=state.client.request(reqwest::Method::from_bytes(input.method.as_bytes()).map_err(|_|"Método inválido")?,format!("{SERVER}{}",input.path)).header("Origin",SERVER);
 if !cookie.is_empty(){request=request.header("Cookie",cookie)}
 for (k,v) in input.headers {if ["content-type","x-csrf-token","x-file-name","range"].contains(&k.to_lowercase().as_str()){request=request.header(k,v)}}
 if let Some(body)=input.body {if body.len()>36*1024*1024{return Err("Archivo demasiado grande".into())}request=request.body(STANDARD.decode(body).map_err(|_|"Contenido inválido")?)}
 let mut response=request.send().await.map_err(|_|"No se puede conectar. Tus cambios locales se conservan.")?;let status=response.status().as_u16();let cookie=response.headers().get(reqwest::header::SET_COOKIE).and_then(|v|v.to_str().ok()).map(|v|v.split(';').next().unwrap_or("").to_string());
 let mut headers=std::collections::HashMap::new();for k in ["content-type","content-range","accept-ranges"]{if let Some(v)=response.headers().get(k).and_then(|v|v.to_str().ok()){headers.insert(k.to_string(),v.to_string());}}
 let mut bytes=Vec::new();while let Some(chunk)=response.chunk().await.map_err(|_|"Descarga interrumpida")?{if bytes.len()+chunk.len()>30*1024*1024{return Err("Respuesta demasiado grande".into())}bytes.extend_from_slice(&chunk);}
 if let Some(cookie)=cookie{let mut v=state.vault.lock().map_err(|_|"Error local")?;if !v.unlocked(){return Err("Caja local bloqueada".into())}v.contents.cookie=if cookie=="basurto="{String::new()}else{cookie};v.save()?;}
 Ok(ApiOutput{status,body:STANDARD.encode(bytes),headers})
}
#[tauri::command]fn school_title(name:String,app:tauri::AppHandle)->Result<(),String>{if name.trim().is_empty()||name.chars().count()>100||name.chars().any(|c|c.is_control()){return Err("Nombre no válido".into())}if let Some(window)=app.get_webview_window("main"){window.set_title(&name).map_err(|_|"No se pudo actualizar el título")?;}Ok(())}
#[tauri::command]fn open_course_url(url:String,app:tauri::AppHandle,state:State<AppState>)->Result<(),String>{let parsed=reqwest::Url::parse(&url).map_err(|_|"Enlace inválido")?;if parsed.origin().ascii_serialization()!="https://basurto-cursos.admobility26.workers.dev"||!parsed.path().starts_with("/c/"){return Err("Destino no permitido".into())}let v=state.vault.lock().map_err(|_|"Error local")?;if !v.unlocked(){return Err("Desbloquea Basurto".into())}drop(v);app.opener().open_url(url,None::<&str>).map_err(|_|"No se pudo abrir el navegador".into())}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run(){tauri::Builder::default().plugin(tauri_plugin_opener::init()).setup(|app|{let dir=app.path().app_data_dir()?;std::fs::create_dir_all(&dir)?;
 #[cfg(unix)]{use std::os::unix::fs::PermissionsExt;std::fs::set_permissions(&dir,std::fs::Permissions::from_mode(0o700))?;}
 app.manage(movie::MovieState::default());
 app.manage(media::MediaState(Mutex::new(media::MediaStore::new(dir.join("media")))));
 app.manage(AppState{vault:Mutex::new(Vault::new(dir.join("basurto.vault"))),client:reqwest::Client::builder().redirect(reqwest::redirect::Policy::none()).timeout(Duration::from_secs(90)).build()?});Ok(())})
 .register_asynchronous_uri_scheme_protocol("basurto-media",|ctx,request,responder|{let app=ctx.app_handle().clone();std::thread::spawn(move||responder.respond(media::respond(&app,request)));})
 .invoke_handler(tauri::generate_handler![school_title,open_course_url,vault_status,vault_unlock,vault_read,vault_write,vault_lock,materials_key,api_request,map::map_tile,media::media_request,movie::movie_request,course::course_request])
 .run(tauri::generate_context!()).expect("No se pudo iniciar Basurto");}
