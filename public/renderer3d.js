/* DUEL ARENA — 3D renderer (Three.js). Gameplay/network logic remains authoritative on server. */
(() => {
  const THREE = window.THREE;
  if (!THREE) {
    console.error("Three.js não carregou; usando renderização 2D de segurança.");
    document.getElementById("arena")?.classList.remove("legacy-2d");
    document.getElementById("adventureCanvas")?.classList.remove("legacy-2d");
    return;
  }
  const themes = {
    forest:{ground:0x527a3d,accent:0x9acb63,wall:0x70513a,sky:0x172b22},
    jungle:{ground:0x285b43,accent:0x72bd55,wall:0x60462e,sky:0x10271f},
    desert:{ground:0xc89a56,accent:0xf0d18b,wall:0x98613b,sky:0x49301f},
    volcano:{ground:0x302b35,accent:0xff7138,wall:0x51434b,sky:0x1c1118},
    city:{ground:0x536575,accent:0x9bb9c7,wall:0x384957,sky:0x182632},
    tundra:{ground:0xb9d8df,accent:0xf4ffff,wall:0x6d9cac,sky:0x294354},
    ice:{ground:0x75b8d1,accent:0xe5fbff,wall:0x4b8eaf,sky:0x183b55},
    neon:{ground:0x29234e,accent:0x44eaff,wall:0x65418c,sky:0x100f2b}
  };
  const arenaCanvas=document.getElementById("arena"), advCanvas=document.getElementById("adventureCanvas");
  function mount(source,id){
    const host=source.parentElement, canvas=document.createElement("canvas");
    canvas.id=id;canvas.className="three-arena";host.appendChild(canvas);
    const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));
    renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
    const scene=new THREE.Scene();
    const camera=new THREE.PerspectiveCamera(43,1,.1,5000);
    camera.position.set(0,42,48);camera.lookAt(0,0,0);
    scene.add(new THREE.HemisphereLight(0xd8edff,0x34402b,2.0));
    const sun=new THREE.DirectionalLight(0xffedcf,3.0);sun.position.set(-35,65,28);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-75;sun.shadow.camera.right=75;sun.shadow.camera.top=75;sun.shadow.camera.bottom=-75;scene.add(sun);
    return {source,canvas,renderer,scene,camera,sun,group:null,theme:null,objects:new Map(),lastW:0,lastH:0};
  }
  let multi,solo;
  try { multi=mount(arenaCanvas,"arena3d");solo=mount(advCanvas,"adventure3d"); }
  catch(error){
    console.error("WebGL indisponível; mantendo modo de segurança 2D.",error);
    arenaCanvas.classList.remove("legacy-2d");advCanvas.classList.remove("legacy-2d");
    document.getElementById("arena3d")?.remove();document.getElementById("adventure3d")?.remove();
    return;
  }
  arenaCanvas.classList.add("legacy-2d");advCanvas.classList.add("legacy-2d");
  const mat=(color,roughness=.82,metalness=.05)=>new THREE.MeshStandardMaterial({color,roughness,metalness});

  function makeBiomeTexture(themeName){
    const palette={
      forest:["#536f3e","#718d4e","#354c31"],jungle:["#244f3a","#397454","#183b2d"],
      desert:["#bd9256","#d6b477","#956b40"],volcano:["#292b31","#51434a","#17191f"],
      city:["#586b78","#71838c","#394a56"],tundra:["#a9cbd0","#d7e7e7","#789ba6"],
      ice:["#6caec7","#b5e1eb","#43849f"],neon:["#272044","#44376b","#17152f"]
    }[themeName]||["#536f3e","#718d4e","#354c31"];
    const canvas=document.createElement("canvas");canvas.width=canvas.height=512;
    const c=canvas.getContext("2d");c.fillStyle=palette[0];c.fillRect(0,0,512,512);
    let seed=themeName.split("").reduce((a,ch)=>a+ch.charCodeAt(0),913);
    const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<11500;i++){
      const x=rnd()*512,y=rnd()*512,r=.35+rnd()*2.4;
      c.globalAlpha=.08+rnd()*.22;c.fillStyle=rnd()>.5?palette[1]:palette[2];
      c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=1;
    if(themeName==="desert"){
      for(let i=0;i<36;i++){c.strokeStyle="rgba(255,226,165,.12)";c.lineWidth=1+rnd()*3;c.beginPath();const y=rnd()*512;c.moveTo(0,y);c.bezierCurveTo(150,y-30,330,y+30,512,y-10);c.stroke();}
    }else if(themeName==="ice"||themeName==="tundra"){
      for(let i=0;i<90;i++){c.strokeStyle="rgba(255,255,255,.2)";c.lineWidth=1;c.beginPath();let x=rnd()*512,y=rnd()*512;c.moveTo(x,y);c.lineTo(x+8+rnd()*35,y-5-rnd()*18);c.stroke();}
    }else if(themeName==="city"){
      for(let i=0;i<120;i++){c.fillStyle="rgba(15,25,32,.16)";c.fillRect(rnd()*512,rnd()*512,3+rnd()*20,2+rnd()*8);}
    }
    c.globalAlpha=1;return new THREE.CanvasTexture(canvas);
  }
  function makeWallTexture(themeName){
    const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
    const c=canvas.getContext("2d");const base=themes[themeName]||themes.forest;
    c.fillStyle="#"+base.wall.toString(16).padStart(6,"0");c.fillRect(0,0,256,256);
    let seed=themeName.length*1871;const rnd=()=>{seed=(seed*1103515245+12345)>>>0;return seed/4294967296;};
    for(let i=0;i<900;i++){c.globalAlpha=.08+rnd()*.18;c.fillStyle=rnd()>.5?"#ffffff":"#071019";c.fillRect(rnd()*256,rnd()*256,2+rnd()*22,2+rnd()*12);}
    c.globalAlpha=1;return new THREE.CanvasTexture(canvas);
  }

  function box(parent,x,y,z,w,h,d,material,cast=true){
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;
  }
  function cylinder(parent,x,y,z,r1,r2,h,material,segments=12){
    const m=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,segments),material);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m;
  }
  function buildWorld(view,themeName,worldW,worldH,walls){
    const t=themes[themeName]||themes.forest,scene=view.scene;
    while(scene.children.length>2){const o=scene.children[scene.children.length-1];scene.remove(o);}
    view.objects.clear();view.theme=themeName;
    scene.background=new THREE.Color(t.sky);scene.fog=new THREE.Fog(t.sky,95,185);
    const groundTexture=makeBiomeTexture(themeName);groundTexture.wrapS=groundTexture.wrapT=THREE.RepeatWrapping;groundTexture.repeat.set(worldW/22,worldH/22);groundTexture.anisotropy=8;
    const groundMat=new THREE.MeshStandardMaterial({color:0xffffff,map:groundTexture,roughness:1,metalness:0});
    const ground=new THREE.Mesh(new THREE.PlaneGeometry(worldW,worldH),groundMat);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
    const grid=new THREE.GridHelper(Math.max(worldW,worldH),Math.round(Math.max(worldW,worldH)/8),t.accent,t.accent);grid.position.y=.025;grid.material.transparent=true;grid.material.opacity=.09;scene.add(grid);
    const wallTexture=makeWallTexture(themeName);wallTexture.wrapS=wallTexture.wrapT=THREE.RepeatWrapping;wallTexture.repeat.set(2,1);
    const wallMat=new THREE.MeshStandardMaterial({color:0xffffff,map:wallTexture,roughness:.88,metalness:.08}),edgeMat=mat(t.accent,.55,.2);
    const perimeterMat=mat(t.wall,.72,.16);
    const halfW=worldW/20,halfH=worldH/20;
    box(scene,0,1.45,-halfH,worldW/10,2.9,.8,perimeterMat);
    box(scene,0,1.45,halfH,worldW/10,2.9,.8,perimeterMat);
    box(scene,-halfW,1.45,0,.8,2.9,worldH/10,perimeterMat);
    box(scene,halfW,1.45,0,.8,2.9,worldH/10,perimeterMat);
    walls.forEach((w,i)=>{
      const x=(w.x+w.w/2-worldW/2)/10,z=(w.y+w.h/2-worldH/2)/10;
      const width=w.w/10,depth=w.h/10,height=themeName==="forest"||themeName==="jungle"?2.9:2.1;
      const block=box(scene,x,height/2,z,width,height,depth,wallMat);
      const cap=box(scene,x,height+.07,z,width+.08,.14,depth+.08,edgeMat,false);
      block.userData.wallIndex=i;cap.userData.wallIndex=i;
      if(themeName==="forest"||themeName==="jungle"){
        for(let n=0;n<3;n++){const crown=cylinder(scene,x+(n-1)*.45,height+1.05,z,.95,.15,1.8,mat(n%2?0x347c43:0x4c9b4b),7);crown.position.y=height+1.05;}
      }else if(themeName==="desert"){
        const rock= new THREE.Mesh(new THREE.DodecahedronGeometry(Math.max(width,depth)*.58,0),mat(0xb87945));rock.position.set(x,height+.5,z);rock.scale.y=.72;rock.castShadow=true;scene.add(rock);
      }else if(themeName==="ice"||themeName==="tundra"){
        const ice=new THREE.Mesh(new THREE.ConeGeometry(Math.max(width,depth)*.48,3.4,6),mat(0xcaf5ff,.25,.2));ice.position.set(x,height+1.6,z);ice.castShadow=true;scene.add(ice);
      }else if(themeName==="volcano"){
        const glow=new THREE.PointLight(0xff5428,1.1,9);glow.position.set(x,height+.2,z);scene.add(glow);
      }
    });
    // Distinct biome landmarks and 3D dressing, placed away from collision blocks.
    let seed=themeName.split("").reduce((a,c)=>a+c.charCodeAt(0),77);const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    for(let i=0;i<42;i++){
      const x=(rnd()-.5)*worldW/10,z=(rnd()-.5)*worldH/10;
      if(walls.some(w=>Math.abs(x-(w.x+w.w/2-worldW/2)/10)<w.w/10+2&&Math.abs(z-(w.y+w.h/2-worldH/2)/10)<w.h/10+2))continue;
      if(themeName==="forest"||themeName==="jungle"){
        cylinder(scene,x,.85,z,.16,.22,1.7,mat(0x67452d),7);
        const crown=new THREE.Mesh(new THREE.IcosahedronGeometry(1.05+rnd()*.45,1),mat(i%3?0x347b3f:0x68a94b));crown.position.set(x,2.05,z);crown.scale.y=1.12;crown.castShadow=true;scene.add(crown);
      }else if(themeName==="desert"){
        const cactus=box(scene,x,.85,z,.32,1.7,.32,mat(0x4d9852));box(scene,x-.42,1.05,z,.26,.7,.28,mat(0x5ca75b));box(scene,x+.4,1.3,z,.26,.7,.28,mat(0x5ca75b));
      }else if(themeName==="ice"||themeName==="tundra"){
        const pine=new THREE.Mesh(new THREE.ConeGeometry(.8,2.8,6),mat(0x2f777f));pine.position.set(x,1.4,z);pine.castShadow=true;scene.add(pine);
        if(i%9===0){const body=new THREE.Mesh(new THREE.SphereGeometry(.38,12,10),mat(0x1d3344));body.position.set(x, .45,z);body.scale.y=1.35;scene.add(body);const belly=new THREE.Mesh(new THREE.SphereGeometry(.25,10,8),mat(0xf4fbff));belly.position.set(x,.48,z+.27);scene.add(belly);}
      }else if(themeName==="volcano"){
        const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.7+rnd()*.65,0),mat(0x51434b));rock.position.set(x,.45,z);rock.scale.y=.65;rock.castShadow=true;scene.add(rock);
      }else if(themeName==="city"){
        box(scene,x,.75,z,1.1,1.5,1.1,mat(0x607787));for(let n=0;n<3;n++)box(scene,x-.28+n*.28,1.05,z+.57,.12,.18,.04,mat(0x9edce7),false);
      }else{
        const pillar=new THREE.Mesh(new THREE.OctahedronGeometry(.8,0),new THREE.MeshStandardMaterial({color:0x41eaff,emissive:0x167eaa,emissiveIntensity:1.3}));pillar.position.set(x,.8,z);pillar.scale.y=1.6;scene.add(pillar);
      }
    }
    if(themeName==="volcano"){
      const lavaMat=new THREE.MeshStandardMaterial({color:0xff4b24,emissive:0xe52b10,emissiveIntensity:1.4,roughness:.35});
      for(let i=0;i<5;i++){const strip=box(scene,(i-2)*15,.06,Math.sin(i)*28,1.5,.08,worldH/10*.8,lavaMat,false);strip.rotation.y=(i%2?-.12:.12);}
    }
    view.group=new THREE.Group();scene.add(view.group);
  }
  function tank(color){
    const g=new THREE.Group(),dark=mat(0x172029,.72,.35),paint=mat(color,.34,.48),light=mat(0xaebec2,.35,.62),rubber=mat(0x10151b);
    for(const side of [-1,1]){
      box(g,0,.42,side*.82,2.55,.72,.38,rubber);
      for(let i=-2;i<=2;i++)cylinder(g,i*.42,.42,side*1.04,.24,.24,.12,light,12).rotation.x=Math.PI/2;
      box(g,0,.62,side*1.05,2.5,.12,.1,dark);
    }
    box(g,0,.72,0,2.35,.65,1.35,paint);
    box(g,-.12,1.08,0,1.55,.22,1.12,light);
    const turret=new THREE.Group();turret.position.set(.1,1.28,0);g.add(turret);
    cylinder(turret,0,.04,0,.68,.68,.34,paint,16);
    box(turret,.82,.05,0,1.45,.22,.24,dark);
    box(turret,1.45,.05,0,.28,.3,.34,light);
    cylinder(turret,-.2,.25,0,.23,.23,.12,light,12);
    for(const x of [-.8,.8])for(const z of [-.58,.58])cylinder(g,x,1.12,z,.07,.07,.06,light,10).rotation.x=Math.PI/2;
    g.userData.turret=turret;g.userData.wheels=[];
    for(const side of [-1,1])for(let i=-2;i<=2;i++)g.userData.wheels.push(g.children.find(m=>m.geometry&&m.geometry.type==="CylinderGeometry"&&Math.abs(m.position.x-i*.42)<.001&&Math.abs(m.position.z-side*1.04)<.001));
    return g;
  }
  function makeRing(radius,color,opacity=.5){const m=new THREE.Mesh(new THREE.TorusGeometry(radius,.075,8,64),new THREE.MeshBasicMaterial({color,transparent:true,opacity,side:THREE.DoubleSide}));m.rotation.x=Math.PI/2;return m;}
  function labelSprite(text){const cv=document.createElement("canvas");cv.width=256;cv.height=64;const x=cv.getContext("2d");x.fillStyle="rgba(7,14,20,.78)";x.beginPath();x.roundRect(4,4,248,56,12);x.fill();x.font="bold 28px Arial";x.textAlign="center";x.fillStyle="#f4f7ef";x.fillText(String(text||"OPERADOR").slice(0,16),128,42);const tex=new THREE.CanvasTexture(cv);const m=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false}));m.scale.set(4.4,1.1,1);return m;}
  function syncTank(view,id,x,y,angle,color,name,hp,heading=angle){
    let item=view.objects.get(id);if(!item){item=tank(color);item.userData.label=labelSprite(name);item.add(item.userData.label);item.userData.label.position.set(0,2.9,0);item.userData.shield=makeRing(1.8,0x58dfff,.72);item.add(item.userData.shield);item.userData.blades=new THREE.Group();for(let k=0;k<4;k++){const blade=new THREE.Mesh(new THREE.BoxGeometry(.16,.12,1.05),mat(0xb7e8ff,.3,.65));blade.rotation.y=k*Math.PI/2;item.userData.blades.add(blade);}item.userData.blades.position.y=.3;item.add(item.userData.blades);view.group.add(item);view.objects.set(id,item);}
    item.position.set((x-(view===multi?1000:500))/10,0,(y-(view===multi?650:310))/10);
    item.rotation.y=-(heading??angle);
    item.userData.turret.rotation.y=(heading??angle)-angle;
    item.visible=true;item.userData.hp=hp;
    const speed=Math.hypot(item.position.x-(item.userData.lastX??item.position.x),item.position.z-(item.userData.lastZ??item.position.z));
    if(item.userData.wheels)for(const wheel of item.userData.wheels)if(wheel)wheel.rotation.x+=speed*2.2;
    item.userData.lastX=item.position.x;item.userData.lastZ=item.position.z;
    return item;
  }
  const aimRaycaster=new THREE.Raycaster(),aimPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),aimHit=new THREE.Vector3();
  window.__duel3dAim=(pixelX,pixelY)=>{const view=!document.getElementById("adventurePanel").classList.contains("hidden")?solo:multi;const rect=view.canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;const ndc=new THREE.Vector2((pixelX/ view.source.width)*2-1,-(pixelY/view.source.height)*2+1);aimRaycaster.setFromCamera(ndc,view.camera);if(!aimRaycaster.ray.intersectPlane(aimPlane,aimHit))return null;return {x:aimHit.x*10+(view===multi?1000:500),y:aimHit.z*10+(view===multi?650:310)};};
  function resize(view){
    const r=view.source.getBoundingClientRect(),w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));
    if(w!==view.lastW||h!==view.lastH){view.lastW=w;view.lastH=h;view.renderer.setSize(w,h,false);view.camera.aspect=w/h;view.camera.updateProjectionMatrix();view.canvas.style.width="100%";view.canvas.style.height="100%";}
  }
  function frame(){
    requestAnimationFrame(frame);
    const advMode=!document.getElementById("adventurePanel").classList.contains("hidden");
    const view=advMode?solo:multi,other=advMode?multi:solo;
    other.canvas.style.display="none";view.canvas.style.display="block";resize(view);
    if(advMode){
      const s=window.__adventureState;if(!s){view.renderer.render(view.scene,view.camera);return;}
      const adventureWalls=(s.obstacles||[]).map(([x,y,w,h])=>({x,y,w,h}));
      if(view.theme!=="adventure")buildWorld(view,"forest",1000,620,adventureWalls);
      view.theme="adventure";
      const ax=s.player?(s.player.x-500)/10:0,az=s.player?(s.player.y-310)/10:0;
      const playerHeading=s.player?.heading??s.player?.angle??0;
      view.camera.position.set(ax-Math.cos(playerHeading)*24,23,az-Math.sin(playerHeading)*24);
      view.camera.lookAt(ax+Math.cos(playerHeading)*3,0,az+Math.sin(playerHeading)*3);
      view.objects.forEach((o,k)=>{if(String(k).startsWith("enemy")&&!s.enemies.some(e=>"enemy"+e.id===k&&e.hp>0)) {view.group.remove(o);view.objects.delete(k);}});
      if(s.player){syncTank(view,"hero",s.player.x,s.player.y,s.player.angle,0xc5e36b,"",s.player.hp);}
      s.enemies.filter(e=>e.hp>0).forEach(e=>{const o=syncTank(view,"enemy"+e.id,e.x,e.y,Math.atan2(s.player.y-e.y,s.player.x-e.x),e.boss?0xb83243:0xd16b58,"",e.hp);o.scale.setScalar(e.boss?1.35:1);});
      const shotIds=new Set();
      (s.shots||[]).forEach((b,i)=>{const id="advshot"+i;shotIds.add(id);let o=view.objects.get(id);if(!o){o=new THREE.Mesh(new THREE.SphereGeometry(.16,10,8),new THREE.MeshBasicMaterial({color:0xffdf86}));view.group.add(o);view.objects.set(id,o);}o.position.set((b.x-500)/10,.5,(b.y-310)/10);});
      for(const [id,o] of view.objects){if(String(id).startsWith("advshot")&&!shotIds.has(id)){view.group.remove(o);view.objects.delete(id);}}
      view.renderer.render(view.scene,view.camera);return;
    }
    const s=window.__duelState;
    if(!s){view.renderer.render(view.scene,view.camera);return;}
    const theme=window.__duelTheme||"forest";
    if(view.theme!==theme)buildWorld(view,theme,2000,1300,window.__duelWalls||[]);
    const me=s.players.find(p=>p.id===window.__duelMyId);
    const cx=me?me.x:1000,cy=me?me.y:650;
    const myHeading=me?(me.heading??me.angle??0):0;
    const cameraX=(cx-1000)/10,cameraZ=(cy-650)/10;
    view.camera.position.set(cameraX-Math.cos(myHeading)*29,26,cameraZ-Math.sin(myHeading)*29);
    view.camera.lookAt(cameraX+Math.cos(myHeading)*4,0,cameraZ+Math.sin(myHeading)*4);
    const liveIds=new Set();
    s.players.filter(p=>p.connected&&p.lives>0).forEach(p=>{liveIds.add(p.id);syncTank(view,p.id,p.x,p.y,p.angle,p.skin==="crimson"?0xff5268:p.skin==="ice"?0x74d9ff:p.skin==="gold"?0xf3c65f:p.skin==="toxic"?0x8aff66:0xc5e36b,p.name,p.hp,p.heading??p.angle);});
    const cloneIds=new Set((s.clones||[]).map(c=>"clone"+c.id));
    view.objects.forEach((o,id)=>{if(!liveIds.has(id)&&!String(id).startsWith("crate")&&!cloneIds.has(id)){view.group.remove(o);view.objects.delete(id);}});
    (s.clones||[]).forEach((c,i)=>{const id="clone"+c.id;let o=view.objects.get(id);if(!o){o=tank(0x9e83e8);view.group.add(o);view.objects.set(id,o);}o.position.set((c.x-1000)/10,0,(c.y-650)/10);o.rotation.y=-c.angle;});
    (s.clones||[]).forEach(c=>{const id="clone"+c.id;let o=view.objects.get(id);if(!o){o=tank(0x9e83e8);view.group.add(o);view.objects.set(id,o);}o.position.set((c.x-1000)/10,0,(c.y-650)/10);o.rotation.y=-c.angle;});
    (s.crates||[]).forEach(c=>{
      const id="crate"+c.id;let o=view.objects.get(id);
      if(!o){
        o=new THREE.Group();const crateColor=c.type==="medkit"?0xff5268:0xf2cf68;
        box(o,0,0,0,.92,.92,.92,mat(crateColor,.38,.24));
        const trim=mat(0x172029,.55,.3);
        for(const x of [-.49,.49])box(o,x,0,0,.08,1,.98,trim);
        if(c.type==="medkit"){
          const white=mat(0xffffff,.35,.08),cross=mat(0xffffff,.3,.08);
          box(o,0,.48,0,.26,.08,.72,cross);box(o,0,.48,0,.72,.08,.26,cross);
        }else{
          const glow=makeRing(.42,0xffe7a1,.85);glow.position.y=.52;o.add(glow);
        }
        o.traverse(m=>{if(m.isMesh)m.castShadow=true;});
        view.group.add(o);view.objects.set(id,o);
      }
      o.position.set((c.x-1000)/10,.72,(c.y-650)/10);o.rotation.y+=.012;
    });
    const bulletIds=new Set();
    (s.bullets||[]).forEach(b=>{const id="bullet"+b.id;bulletIds.add(id);let o=view.objects.get(id);if(!o){const color=b.type==="rocket"?0xff7138:b.type==="electric"?0x6deaff:b.type==="blackhole"?0x9d68ff:b.type==="flame"?0xff642e:0xffe7a1;o=new THREE.Mesh(new THREE.SphereGeometry(b.type==="rocket"?.27:.17,12,10),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.65,roughness:.35}));view.group.add(o);view.objects.set(id,o);}o.position.set((b.x-1000)/10,.55,(b.y-650)/10);});
    for(const [id,o] of view.objects){if(String(id).startsWith("bullet")&&!bulletIds.has(id)){view.group.remove(o);view.objects.delete(id);}}
    const explosionIds=new Set();
    (s.explosions||[]).forEach((e,i)=>{
      const id="explosion"+i;explosionIds.add(id);let o=view.objects.get(id);
      if(!o){o=new THREE.Mesh(new THREE.TorusGeometry(1,.13,8,32),new THREE.MeshBasicMaterial({color:0xff8a3d,transparent:true,opacity:.9}));o.rotation.x=Math.PI/2;view.group.add(o);view.objects.set(id,o);}
      o.position.set((e.x-1000)/10,.24,(e.y-650)/10);const k=Math.max(.1,1-(e.remaining||0)/520);o.scale.setScalar(Math.max(.3,(e.radius||80)/10*k));o.material.opacity=Math.max(.08,1-k);
    });
    for(const [id,o] of view.objects){if(String(id).startsWith("explosion")&&!explosionIds.has(id)){view.group.remove(o);view.objects.delete(id);}}
    let gas=view.objects.get("gasRing");
    if(s.gas){
      if(!gas){gas=new THREE.Mesh(new THREE.RingGeometry(.985,1,128),new THREE.MeshBasicMaterial({color:0xc45bdf,transparent:true,opacity:.26,side:THREE.DoubleSide,depthWrite:false}));gas.rotation.x=-Math.PI/2;view.group.add(gas);view.objects.set("gasRing",gas);}
      gas.position.set((s.gas.x-1000)/10,.12,(s.gas.y-650)/10);gas.scale.setScalar(s.gas.radius/10);
    }else if(gas){view.group.remove(gas);view.objects.delete("gasRing");}
    const blackholeIds=new Set();
    (s.blackholes||[]).forEach((b,i)=>{
      const id="blackhole"+i;blackholeIds.add(id);let o=view.objects.get(id);
      if(!o){o=new THREE.Group();const core=new THREE.Mesh(new THREE.SphereGeometry(.75,18,14),new THREE.MeshBasicMaterial({color:0x10051d}));o.add(core);for(let j=0;j<3;j++){const ring=makeRing(1.2+j*.34,0x9c58ff,.72-j*.12);ring.rotation.z=j*.55;o.add(ring);}view.group.add(o);view.objects.set(id,o);}
      o.position.set((b.x-1000)/10,.8,(b.y-650)/10);o.rotation.y+=.035;
    });
    for(const [id,o] of view.objects){if(String(id).startsWith("blackhole")&&!blackholeIds.has(id)){view.group.remove(o);view.objects.delete(id);}}
    view.renderer.render(view.scene,view.camera);
  }
  window.addEventListener("resize",()=>{multi.lastW=solo.lastW=0;});
  frame();
})();