// Submódulos (tipos de gasto) e regras de identificação automática pelo texto do extrato.
// A área decide em qual módulo o gasto aparece, mesmo quando foi pago no cartão de crédito.

export const areas={
 'Despesas de Casa':[
  'Água e esgoto','Energia elétrica','Gás','Internet, TV e telefone fixo','Aluguel','Condomínio',
  'IPTU e taxas do imóvel','Supermercado','Hortifrúti e feira','Açougue e peixaria','Padaria',
  'Itens do dia a dia (limpeza e higiene)','Água mineral e galão','Manutenção e reparos',
  'Móveis e eletrodomésticos','Utensílios, cama, mesa e banho','Decoração e jardinagem',
  'Serviços domésticos (diarista)','Seguro residencial','Animais de estimação','Despesas gerais da casa'
 ],
 'Despesas Pessoais':[
  'Cartão de crédito','Cartão de débito','Compras avulsas','Parcelas do carro','Financiamentos',
  'Empréstimos pessoais','Consórcios','Seguros (vida e outros)',
  'Farmácia e medicamentos','Plano de saúde','Consultas, exames e dentista','Academia e esportes',
  'Cuidados pessoais e beleza','Vestuário e calçados','Restaurantes e lanches','Delivery de comida',
  'Combustível','Transporte por aplicativo','Transporte público','Estacionamento e pedágio',
  'Manutenção do veículo','IPVA, seguro e licenciamento','Educação e cursos','Livros e papelaria',
  'Lazer e passeios','Viagens e hospedagem','Assinaturas e streaming','Celular',
  'Presentes e doações','Filhos (escola, mesada, atividades)','Tarifas e encargos bancários',
  'Impostos e taxas','Previdência (INSS)','Imposto de renda retido','Vale-alimentação e refeição','Descontos em folha','Serviços profissionais','Fatura de cartão não detalhada','Compromissos avulsos'
 ]
}
// Tipos que mudam o comportamento do lançamento (fatura, juros, consórcio).
export const special={'Cartão de crédito':'Cartão de Crédito','Parcelas do carro':'Financiamentos','Financiamentos':'Financiamentos','Empréstimos pessoais':'Financiamentos','Consórcios':'Consórcios'}
export const hidden=['Fatura de cartão não detalhada','Compromissos avulsos']
export const incomeSubs={
 'Salário':['Salário','Adiantamento','13º salário','Férias'],
 'Comissões':['Comissões'],
 'Bônus':['Bônus e PLR'],
 'Outras receitas':['Rendimentos de aplicações','Reembolsos e estornos','Vendas','Aluguel recebido','Presentes recebidos','Receitas diversas']
}
// Categorias antigas de casa continuam válidas e já levam o submódulo equivalente.
export const legacy={'Aluguel':'Aluguel','Água':'Água e esgoto','Energia':'Energia elétrica'}

export function areaOf(sub){
 for(const [area,list] of Object.entries(areas))if(list.includes(sub))return area
 return ''
}
// Área de um lançamento: categoria própria ou, no cartão, a área do submódulo.
// Só existem dois grupos de despesa: casa e pessoais. Entradas ficam com a própria categoria.
const incomeCats=['Salário','Comissões','Bônus','Outras receitas']
export function areaOfEntry(t){
 if(incomeCats.includes(t.category))return t.category
 if(t.category in legacy||t.category==='Despesas de Casa')return 'Despesas de Casa'
 if(t.sub&&areaOf(t.sub))return areaOf(t.sub)
 return 'Despesas Pessoais'
}
// Categoria interna a partir do grupo, do tipo e do cartão escolhido.
export function categoryFor(area,sub,card){
 if(card||sub==='Cartão de crédito')return 'Cartão de Crédito'
 if(special[sub])return special[sub]
 return area
}
export function subsFor(category){
 if(areas[category])return areas[category]
 if(category in legacy)return [legacy[category]]
 if(incomeSubs[category])return incomeSubs[category]
 if(category==='Cartão de Crédito')return [...areas['Despesas de Casa'],...areas['Despesas Pessoais']]
 return []
}

const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase()
// [expressão, submódulo]. A ordem importa: a primeira que casar vence.
const rules=[
 [/PAG(AMENTO|TO)?\.? ?(DE )?FATURA|PGTO FAT|PAG FAT|FATURA CART|CARTAO DE CREDITO PAG|DEB(ITO)? AUT(OMATICO)? CART/,'#fatura'],
 [/DROGA|FARMAC|PACHECO|PANVEL|PAGUE ?MENOS|DROGASIL|VENANCIO|DROGA RAIA|RAIA DROG|NISSEI|SAO PAULO DROG/,'Farmácia e medicamentos'],
 [/UNIMED|AMIL|BRADESCO SAUDE|SULAMERICA SAUDE|HAPVIDA|NOTREDAME|PORTO SAUDE|PLANO DE SAUDE/,'Plano de saúde'],
 [/LABORAT|CLINICA|HOSPITAL|ODONT|DENTIS|EXAME|CONSULT|DASA|FLEURY|LAVOISIER|SABIN/,'Consultas, exames e dentista'],
 [/MERCADO ?PAGO|MERCADO ?LIVRE|MERCADOLIVRE|PAYPAL|PICPAY|PAGSEGURO|SHOPEE|AMAZON(?! PRIME| LIVROS)|ALIEXPRESS/,'#skip'],
 [/HORTIFRUTI|SACOLAO|FEIRA|QUITANDA|VERDURA/,'Hortifrúti e feira'],
 [/ACOUGUE|CARNES|PEIXARIA|FRIGORIF/,'Açougue e peixaria'],
 [/PADARIA|PANIFIC|CONFEITARIA/,'Padaria'],
 [/SUPERMERC|MERCADO|ATACAD|ASSAI|CARREFOUR|PAO DE ACUCAR|GUANABARA|PREZUNIC|MUNDIAL|EXTRA HIPER|ZONA SUL|SAMS CLUB|MAKRO|BIG BOMPRECO|ATACADAO|SONDA|ST MARCHE|OBA |MINIMERCADO|MERCEARIA/,'Supermercado'],
 [/AGUA MINERAL|GALAO|DISK AGUA/,'Água mineral e galão'],
 [/ULTRAGAZ|LIQUIGAS|SUPERGASBRAS|NACIONAL GAS|COPAGAZ|NATURGY|COMGAS|CEG |GAS NATURAL|BOTIJ/,'Gás'],
 [/CEDAE|SABESP|COPASA|EMBASA|SANEAG|CAGECE|COMPESA|SANEPAR|CORSAN|AGUAS D|SANEAMENTO|AGUAS DO/,'Água e esgoto'],
 [/LIGHT S|ENEL|CEMIG|COPEL|ELETROPAULO|COELBA|CELPE|EQUATORIAL|ENERGISA|CPFL|NEOENERGIA|ENERGIA ELET|AMPLA/,'Energia elétrica'],
 [/CONDOMIN/,'Condomínio'],
 [/ALUGUEL|IMOBILIARIA|QUINTO ANDAR|QUINTOANDAR/,'Aluguel'],
 [/IPTU|TAXA DE LIXO/,'IPTU e taxas do imóvel'],
 [/NETFLIX|SPOTIFY|PRIME VIDEO|AMAZON PRIME|DISNEY|HBO|MAX\.COM|GLOBOPLAY|YOUTUBE|DEEZER|APPLE\.COM|ICLOUD|GOOGLE ONE|PARAMOUNT|CRUNCHYROLL|CHATGPT|OPENAI/,'Assinaturas e streaming'],
 [/VIVO|CLARO|TIM |OI FIBRA|OI S|NET SERV|SKY |INTERNET|TELECOM|FIBRA|ALGAR|BRISANET/,'Internet, TV e telefone fixo'],
 [/IFOOD|RAPPI|AIQFOME|ZE DELIVERY|DELIVERY/,'Delivery de comida'],
 [/RESTAUR|LANCHON|PIZZ|BURGER|MC ?DONALD|BK |SUBWAY|CHURRASC|BAR |BOTEQUIM|CAFE |CAFETERIA|SUSHI|STARBUCKS|OUTBACK|HABIB|SPOLETO|GIRAFFAS/,'Restaurantes e lanches'],
 [/UBER|99 ?APP|99POP|99 TAXI|CABIFY|INDRIVE|TAXI/,'Transporte por aplicativo'],
 [/POSTO|SHELL|IPIRANGA|PETROBRAS|BR MANIA|COMBUST|AUTO POSTO|RAIZEN|ALE COMB/,'Combustível'],
 [/ESTACION|ESTAPAR|PARKING|SEM PARAR|CONECTCAR|VELOE|PEDAGIO|AUTOPASS/,'Estacionamento e pedágio'],
 [/METRO|SUPERVIA|RIOCARD|BILHETE UNICO|ONIBUS|BRT |CPTM|JAE /,'Transporte público'],
 [/OFICINA|AUTO PECAS|AUTOPECAS|PNEU|MECANIC|LAVA ?JATO|AUTO CENTER|BORRACHARIA/,'Manutenção do veículo'],
 [/IPVA|DETRAN|LICENCIAMENTO|SEGURO AUTO|DPVAT/,'IPVA, seguro e licenciamento'],
 [/ACADEMIA|SMART ?FIT|BLUEFIT|BODYTECH|GYMPASS|WELLHUB|SELFIT|CROSSFIT|PILATES/,'Academia e esportes'],
 [/SALAO|BARBEAR|CABELEIR|ESTETICA|BOTICARIO|NATURA|SEPHORA|MANICURE|DEPILA/,'Cuidados pessoais e beleza'],
 [/RENNER|RIACHUELO|C ?& ?A |CEA |ZARA|SHEIN|HERING|MARISA|CALCAD|CENTAURO|NETSHOES|DAFITI|AREZZO|NIKE|ADIDAS|LOJAS AMERICANAS ROUPA/,'Vestuário e calçados'],
 [/PETZ|COBASI|PET ?SHOP|VETERIN|AGROPET|RACAO/,'Animais de estimação'],
 [/LEROY|TELHANORTE|C ?& ?C|MATERIAL DE CONST|MAT CONST|FERRAG|CASA SHOW|OBRAMAX|ELETRIC|HIDRAUL|CHAVEIRO|DEDETIZ/,'Manutenção e reparos'],
 [/TOK ?STOK|ETNA|MOBLY|MADEIRA ?MADEIRA|CASAS BAHIA|MAGAZINE ?LUIZA|MAGALU|PONTO FRIO|FAST SHOP|ELETRODOM|MOVEIS/,'Móveis e eletrodomésticos'],
 [/CAMICADO|ZELO|M ?M ?CASA|UTILIDADES|ARMARINHO|CAMA MESA/,'Utensílios, cama, mesa e banho'],
 [/DIARISTA|FAXINA|PARAFUZO|EMPREGADA DOM/,'Serviços domésticos (diarista)'],
 [/ESCOLA|COLEGIO|CRECHE|MENSALIDADE ESC/,'Filhos (escola, mesada, atividades)'],
 [/FACULDADE|UNIVERSID|CURSO|UDEMY|ALURA|COURSERA|IDIOMAS|INGLES/,'Educação e cursos'],
 [/LIVRARIA|PAPELARIA|KALUNGA|SARAIVA|AMAZON LIVROS/,'Livros e papelaria'],
 [/CINEMA|INGRESSO|SYMPLA|EVENTIM|TEATRO|SHOW |PARQUE|CLUBE/,'Lazer e passeios'],
 [/HOTEL|POUSADA|AIRBNB|BOOKING|DECOLAR|LATAM|GOL LINHAS|AZUL LINHAS|AZUL SA|PASSAGEM|RODOVIARIA/,'Viagens e hospedagem'],
 [/RECARGA|TELEFONIA MOVEL|CELULAR/,'Celular'],
 [/TARIFA|ANUIDADE|IOF|ENCARGO|JUROS (DE )?(CHEQUE|LIMITE|MORA)|CESTA DE SERV|MANUT CONTA/,'Tarifas e encargos bancários'],
 [/DARF|DAS |SIMPLES NAC|IMPOSTO|RECEITA FED|GRU |DETRAN TAXA/,'Impostos e taxas'],
 [/SEGURO VIDA|SEGUROS? (DE )?VIDA|PORTO SEGURO|MAPFRE|TOKIO MARINE|ALLIANZ/,'Seguros (vida e outros)'],
 [/DOACAO|IGREJA|DIZIMO|OFERTA|VAKINHA/,'Presentes e doações'],
 // créditos
 [/SALARIO|FOLHA DE PAG|PROVENTOS|PAGTO SALARIO|CRED SALARIO/,'+Salário'],
 [/RENDIMENTO|REND PAGO|REMUNERACAO|JUROS CRED|RESGATE/,'+Rendimentos de aplicações'],
 [/ESTORNO|REEMBOLSO|DEVOLUCAO|CASHBACK/,'+Reembolsos e estornos'],
 [/COMISS/,'+Comissões']
]
export const transferHint=/TRANSF|TED |DOC |PIX (ENVIADO|RECEBIDO|TRANSF)|TRANSFERENCIA|ENVIO PIX|RECEBIMENTO PIX|APLICACAO|RESGATE AUTOMATICO|POUPANCA/

// Retorna {sub, area, category, kind} sugeridos para o texto do extrato.
export function classify(memo,credit=false){
 const text=' '+fold(memo)+' '
 for(const [re,sub] of rules){
   if(!re.test(text))continue
   if(sub==='#skip')break
   if(sub==='#fatura')return credit?{kind:'ignorar'}:{kind:'fatura'}
   if(sub.startsWith('+')){
     if(!credit)continue
     const name=sub.slice(1)
     const category=Object.entries(incomeSubs).find(([,l])=>l.includes(name))[0]
     return {kind:'receita',sub:name,category}
   }
   if(credit)continue
   return {kind:'despesa',sub,area:areaOf(sub),category:areaOf(sub)}
 }
 return {kind:'pendente',transfer:transferHint.test(text)}
}
export const clean=memo=>String(memo).replace(/\s+/g,' ').trim().slice(0,120)
