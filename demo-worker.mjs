// Deliberately isolated: only a static asset binding, no production API or database.
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.pathname.startsWith('/api/'))return new Response(JSON.stringify({error:'La API de producción no está conectada a esta demostración.'}),{status:403,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 if(!['GET','HEAD'].includes(request.method))return new Response('Método no permitido',{status:405});
 if(url.pathname==='/logo.png')return Response.redirect(new URL('/demo/logo.svg',url),302);
 const response=await env.ASSETS.fetch(request);
 const out=new Response(response.body,response);
 out.headers.set('X-Content-Type-Options','nosniff');
 out.headers.set('Referrer-Policy','strict-origin-when-cross-origin');
 out.headers.set('Permissions-Policy','camera=(), microphone=(), geolocation=()');
 out.headers.set('Cache-Control','no-store');
 out.headers.set('X-Robots-Tag','noindex');
 out.headers.set('Content-Security-Policy',url.pathname.startsWith('/routes/')?"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: https://www.geo.euskadi.eus https://www.ign.es https://tile.openstreetmap.org https://www.cartociudad.es; img-src 'self' data: blob: https://www.geo.euskadi.eus https://www.ign.es https://tile.openstreetmap.org; media-src 'self' blob:; frame-src 'self' blob:; worker-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'none'":"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; frame-src 'self'; worker-src 'self' blob:; font-src 'self' blob: data:; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'");
 return out;
}};
