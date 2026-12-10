const assert = require('node:assert/strict'), fs = require('node:fs');
const React = require('../.expo/auth-test-tools/node_modules/react');
const { act, create } = require('../.expo/auth-test-tools/node_modules/react-test-renderer');
global.IS_REACT_ACT_ENVIRONMENT = true;
const navigations = [], saves = [], include = [];
let section = 'clubs', mode = 'light', refreshes = 0;
const palette = { background:'#f5f5f3', surface:'#fff', surfaceSecondary:'#f0f1f0', text:'#171a1d', secondaryText:'#5f6a70', border:'#d9ded9', accent:'#d97757', input:'#f8f9f8' };
const domain = require('./community-test-loader.cjs')();
const { createProfile } = domain('src/community/domain/profile');
const { calculateStats } = domain('src/community/domain/metrics');
const { progression } = domain('src/community/domain/progression');
const { emptyState } = domain('src/community/data/serialization');
const profile = { ...createProfile({ userId:'owner', username:'leitor', displayName:'Leitor Real', avatar:null },1), bio:'Minha bio' };
const snapshot = { scope:'device', userId:null, books:[], history:[], readingDays:null };
let context = { loading:false, error:null, refresh:async()=>{refreshes++;}, service:{
  setIncludeDeviceLibrary:async v=>include.push(v), saveProfile:async(p,r)=>saves.push({p,r}),
}, view:{ state:{...emptyState('owner'),profile}, snapshot, stats:calculateStats(snapshot,'2026-10-13'), progression:progression(0) } };
const load = require('./community-test-loader.cjs')(require('./community-ui-mocks.cjs')(React, { navigations, params: () => ({ section }), context: () => context,
  palette: () => mode === 'dark' ? { ...palette, text: '#eef2f4', background: '#12171a' } : palette }));
const text = root => root.findAllByType('Text').map(n=>n.children.filter(v=>typeof v==='string').join('')).join('\n');
let renderer;
async function render(Component) { if(renderer)await act(async()=>renderer.unmount()); await act(async()=>{renderer=create(React.createElement(Component));}); return renderer.root; }
function press(label) { const button=renderer.root.findAllByType('Pressable').find(n=>n.props.accessibilityLabel===label);assert(button,`Button ${label}`);return act(async()=>button.props.onPress()); }
(async()=>{
  // 30/11/2026: the clubs are the first page, the three areas are tabs and the personal journey lives in the person's own profile.
  const {CommunityClubsScreen:Home}=load('src/community/presentation/CommunityClubsScreen'),{CommunityProfileScreen:Profile}=load('src/community/presentation/CommunityProfileScreen');
  context.social={listMyClubs:async()=>[]};
  let root=await render(Home); assert.match(text(root),/Leia junto, no seu ritmo/);
  assert.deepEqual(root.findAllByType('Pressable').filter(n=>n.props.accessibilityRole==='tab').map(n=>[n.props.accessibilityLabel,n.props.accessibilityState.selected]),[['Clubes',true],['Fóruns',false],['Pessoas',false]]);
  assert.ok(!root.findAllByType('Pressable').some(n=>n.props.accessibilityLabel==='Voltar'),'as áreas da aba não têm Voltar');
  assert.doesNotMatch(text(root),/pontos|nível|Meta anual|seguidores: 0|Em construção/i,'nada pessoal nem comparação na primeira página');
  { const layout=fs.readFileSync('app/(tabs)/_layout.tsx','utf8'),tab=fs.readFileSync('app/(tabs)/community/_layout.tsx','utf8');
    assert.match(layout,/<Tabs\.Screen name="community" options=\{\{ title: "Comunidade"/);
    assert.ok(layout.indexOf('name="community"')<layout.indexOf('name="settings"'),'Comunidade antes de Conta');
    assert.match(tab,/<CommunityProvider><Stack/);assert.match(tab,/unstable_settings = \{ initialRouteName: "index" \}/);
    assert.ok(!fs.existsSync('app/community')&&!fs.existsSync('app/(tabs)/community.tsx'),'todas as páginas ficam dentro da aba, sem endereço repetido');
    assert.match(fs.readFileSync('app/(tabs)/community/clubs.tsx','utf8'),/<Redirect href=\{"\/community"/,'o endereço antigo dos clubes continua valendo'); }
  for(const [label,path] of [['Fóruns','/community/forums'],['Pessoas','/community/people'],['Meu perfil literário','/community/profile']]){await press(label);assert.equal(navigations.at(-1),path);}
  root=await render(Profile);assert.match(text(root),/Nenhuma atividade ainda/);assert.match(text(root),/Sua biblioteca está vazia/);assert.match(text(root),/Sua jornada literária/);assert.match(text(root),/Só você vê/);
  await press('Incluir estas leituras na minha jornada local');assert.deepEqual(include,[true]);
  await press('Atualizar leituras');assert.equal(refreshes,2);
  const {CommunityFoundationScreen:Foundation}=load('src/community/presentation/CommunityFoundationScreen');
  for(section of ['clubs','forums']) {root=await render(Foundation);assert.match(text(root),/Página não encontrada/,'clubes e fóruns têm telas próprias');await press('Abrir a Comunidade');assert.equal(navigations.at(-1),'/community');}
  section='people';root=await render(Foundation);assert.match(text(root),/Página não encontrada/,'Pessoas tem tela própria, não é mais um espaço em construção');
  section='bad';root=await render(Foundation);assert.match(text(root),/Página não encontrada/);
  root=await render(Profile);assert.match(text(root),/Leitor Real/);await press('Prévia para outros leitores');assert.match(text(renderer.root),/Perfil privado/);assert(!text(renderer.root).includes('Minha bio'));assert.doesNotMatch(text(renderer.root),/pontos de leitura/);
  context.view.state.profile={...profile,privacy:'PUBLIC'};
  context.view.state.activities=[{id:'private',userId:'owner',type:'finished_book',bookId:'one',bookTitle:'Segredo privado',label:null,occurredAt:null,recordedAt:1,privacy:'PRIVATE'},
    {id:'public',userId:'owner',type:'finished_book',bookId:'two',bookTitle:'Obra pública',label:null,occurredAt:null,recordedAt:1,privacy:'PUBLIC'}];
  root=await render(Profile);await press('Prévia para outros leitores');assert.match(text(renderer.root),/Obra pública/);assert.doesNotMatch(text(renderer.root),/pontos de leitura|Incluir estas leituras|Atualizar leituras/,'pontos e controles são só da pessoa');assert(!text(renderer.root).includes('Segredo privado'));
  context.view.state.profile={...profile,privacy:'FOLLOWERS'};root=await render(Profile);await press('Prévia para outros leitores');assert.match(text(renderer.root),/Perfil para seguidores/);
  const {CommunityEditProfileScreen:Edit}=load('src/community/presentation/CommunityEditProfileScreen');
  context.view.state.profile=profile;context.view.state.revision=8;
  root=await render(Edit);
  const change=async(label,value)=>act(async()=>renderer.root.findAllByType('TextInput').find(n=>n.props.accessibilityLabel===label).props.onChangeText(value));
  await change('Bio','Ideias e livros');await change('Gêneros favoritos (separados por vírgula)','Filosofia, História');
  await change('Livros na meta (vazio para remover)','12');await change('Ano da meta','2026');await press('Salvar perfil');
  assert.equal(saves[0].p.bio,'Ideias e livros');assert.deepEqual(saves[0].p.favoriteGenres,['Filosofia','História']);assert.deepEqual(saves[0].p.readingGoal,{year:2026,books:12});assert.equal(saves[0].r,8);
  root=await render(Edit);await change('Livros na meta (vazio para remover)','0');await press('Salvar perfil');assert.match(text(renderer.root),/meta deve ser/);assert.equal(saves.length,1);
  root=await render(Edit);context.service.saveProfile=async()=>{throw Error('disk full');};await press('Salvar perfil');assert.match(text(renderer.root),/armazenamento do aparelho está cheio/);assert.doesNotMatch(text(renderer.root),/disk full/);
  mode='dark';root=await render(Home);const page=root.findAllByType('View')[0];assert.equal(page.props.style.backgroundColor,'#12171a');
  const scroll=root.findByType('ScrollView');assert.equal(scroll.props.contentContainerStyle[1].paddingTop,28);
  for(const p of root.findAllByType('Pressable')) { assert.ok(['button','tab'].includes(p.props.accessibilityRole));assert(Object.assign({},...[p.props.style].flat()).minHeight>=44,p.props.accessibilityLabel); }
  context={...context,view:null,loading:true};root=await render(Home);assert.equal(root.findAllByType('ActivityIndicator').length,1);
  context={...context,error:'Dados corrompidos',loading:false};root=await render(Home);assert.match(text(root),/Dados corrompidos/);await press('Tentar novamente');
  for(const file of ['index','new-club','forums','people','profile','edit-profile','[section]'])assert.equal(typeof load('app/(tabs)/community/'+file).default,'function',file);
  await act(async()=>renderer.unmount());
  console.log('PASS community controlled React UI: routes/actions, empty/error/loading states, privacy preview, profile/goal edits, validation/storage failures, dark theme, safe area and button labels. Not a device or authenticated-browser test.');
})().catch(e=>{console.error(e);process.exitCode=1;});
