// Replace with the verified official app URL before publishing.
const APP_DOWNLOAD_URL = "https://example.com/official-app-download";
const msg = document.getElementById("statusMsg");
function show(text){msg.textContent=text;msg.style.display="block";}
document.getElementById("agree").addEventListener("click",()=>{
  show("Thank you. You can now review the app information and choose whether to download. No private device data has been collected or sent.");
});
document.getElementById("decline").addEventListener("click",()=>{
  show("You declined. No optional device features were accessed. You can close this page.");
});
document.getElementById("download").addEventListener("click",e=>{
  if(APP_DOWNLOAD_URL.includes("example.com")){
    e.preventDefault();show("The download destination is not configured. Add the verified official app URL in public/app.js.");return;
  }
  e.currentTarget.href=APP_DOWNLOAD_URL;
});
