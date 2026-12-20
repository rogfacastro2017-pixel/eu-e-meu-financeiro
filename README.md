# Eu e Meu Financeiro

Ao abrir, a tela Início mostra o saldo projetado do mês, as entradas e despesas, dois atalhos de lançamento e oito módulos. Toque no saldo para abrir o Resumo do mês. Em telas menores que 960 pixels, o botão Menu abre a navegação. Toque na marca Eu e Meu Financeiro para voltar ao Início.

## Acesso pelo celular e computador

Abra [o aplicativo publicado](https://rogfacastro2017-pixel.github.io/eu-e-meu-financeiro/) no navegador de cada dispositivo. Em Dados e Google Drive, toque em Preparar conexão e depois Conectar ao Google. Use a mesma conta pessoal cadastrada como usuária de teste. No domínio publicado o identificador OAuth já está configurado. O roteiro de criação de credenciais abaixo serve para outras instalações.

Após o login, o app combina os registros locais com o Drive, envia alterações ao salvar e consulta a base a cada 15 segundos enquanto a aba está visível. Também verifica ao voltar ao app ou recuperar a internet. Aguarde “Sincronizado” antes de fechar. Não é necessário transferir a base manualmente. Não há execução com a página fechada.

## Retomada da sessão no site publicado

Use um navegador normal, com a sua conta Google conectada. O app lembra o arquivo e, quando disponível, o e-mail da conta usada em cada navegador. Ao reabrir ou expirar o acesso, a página pode passar brevemente pelo Google e voltar sozinha. O [fluxo OAuth do Google para JavaScript](https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow) usa prompt=none. Se a conta não puder ser selecionada, o Google exigir nova autorização ou os dados do navegador forem apagados, conecte novamente. Desconectar no app desativa a retomada nesse navegador sem apagar os registros financeiros locais. Evite dispositivos compartilhados.

O app associa o navegador ao ID do arquivo do Drive. Na primeira conexão com dados locais independentes, confirme a combinação somente na conta correta. O histórico é combinado por UUID, inclusive cartões, parcelas e baixas. Se duas baixas ultrapassarem o saldo da mesma parcela, a sincronização para e preserva as cópias. Exporte ambas antes de corrigir. Evite dar baixa na mesma conta em dois aparelhos ao mesmo tempo.

Aplicativo pessoal estático com módulos ES, gráficos CSS e armazenamento local. O Google Identity Services só é carregado ao preparar a conexão. A API Drive v3 evita manter uma ponte Apps Script e as respectivas permissões de execução. O código funciona em uma origem HTTPS ou em loopback.


## Valor por parcela ou total

No lançamento, “O valor informado é” define se o número digitado é o valor de cada parcela/mês (padrão em casa e pessoais, por exemplo aluguel de R$ 800 por 12 meses) ou o total a dividir (padrão em financiamentos e compras parceladas). A prévia mostra o total e as parcelas antes de salvar.

## Submódulos (tipos de gasto)

Casa e pessoais têm tipos próprios (supermercado, itens do dia a dia, energia, farmácia, combustível etc.). Compras no cartão recebem o tipo e aparecem também no módulo correspondente (ex.: farmácia no cartão aparece em Despesas pessoais com a indicação do cartão), sem contar duas vezes.

## Lançamento genérico: boleto ou Pix pela câmera

Em Início → Lançamento genérico, escolha Código de barras (boleto) ou QR Code Pix. A câmera abre no celular; também é possível tirar uma foto ou colar a linha digitável / Pix copia e cola. O app confere os dígitos verificadores e preenche: no boleto, banco emissor, vencimento e valor (o nome do credor não existe no código de barras e deve ser digitado); em contas de consumo, o tipo (água, energia, telefone, prefeitura); no Pix, nome e cidade de quem recebe e o valor, quando houver. Em seguida pergunta se é à vista ou parcela de um carnê (quantas faltam). O código fica guardado no lançamento, com botão Copiar código, e um mesmo código não pode ser lançado duas vezes. No Android o Chrome usa o leitor nativo; no iPhone o app carrega a biblioteca ZXing (jsDelivr) na primeira leitura.

## Fechamento do mês e conciliação bancária

1. Em Fechamento do mês, cadastre cada conta (corrente, poupança, carteira) e cada cartão como conta do tipo cartão. Informe o número da conta para o app reconhecer o arquivo.
2. Importe o OFX de cada conta e de cada cartão. Movimentos já importados são ignorados pelo FITID. Na primeira importação, o saldo inicial é calculado pelo próprio arquivo (saldo final − movimentos), se não tiver sido informado.
3. Para cada movimento o app sugere uma ação: baixar uma conta do sistema com o mesmo valor e vencimento próximo; vincular a uma baixa já registrada; nova despesa/entrada com o tipo identificado pelo texto (farmácia, supermercado, salário…); pagamento de fatura (baixa as compras do cartão, que vêm do OFX do cartão — não cria despesa nova); transferência entre contas próprias (pareada pelo valor oposto, até 3 dias, sem contar como gasto); compra no cartão (com parcelas “01/03”); ou deixar pendente.
4. Classifique os pendentes e confira, por conta, saldo do extrato × saldo do sistema (saldo inicial + baixas registradas com a conta + transferências). Diferença zero aparece como Conciliado.
5. Feche o mês. Baixas, estornos e importações com data no mês fechado ficam bloqueados até Reabrir mês. Ao registrar um pagamento manual, escolha “Pago com” para ele entrar no saldo da conta.

## Salário e holerites

Em Valores a receber → Salário e holerites:
- Simular e prever salário: informe salário bruto, comissão e bônus previstos e outros descontos em folha. O app calcula INSS 2026 (progressivo, Portaria Interministerial MPS/MF nº 13/2026, teto R$ 8.475,55) e IR 2026 (tabela da Lei 15.191/2025 com a redução da Lei 15.270/2025: isento até R$ 5.000 de rendimento; redução gradual até R$ 7.350), mostra o líquido e o FGTS (8%, depositado pela empresa, não descontado) e lança a previsão mensal como valor estimado.
- Importar holerite (PDF): o contracheque é lido no próprio aparelho (pdf.js, carregado do jsDelivr na primeira vez). O app separa vencimentos e descontos pela coluna do PDF, confere com os totais impressos e com o líquido, e lança cada verba: salário, férias, comissões (inclui DSR), bônus e estornos como entradas; INSS, IR, plano de saúde, odontológico, alimentação, empréstimo consignado e outros como despesas pessoais pagas na data do pagamento. O FGTS fica registrado como informação. A previsão do mês é substituída pelo holerite real.
- No extrato OFX, o crédito do salário com o mesmo valor líquido é reconhecido como “Crédito do holerite” e apenas vinculado, sem duplicar. Se o extrato for importado antes do holerite, o lançamento avulso do crédito é trocado pelo holerite na importação.

## Grupos, tipos e forma de pagamento

Toda despesa pertence a um de dois grupos: Despesas da casa ou Despesas pessoais. Dentro de cada grupo escolhe-se o tipo (casa: água, energia, gás, internet/telefone, aluguel, condomínio, supermercado, itens do dia a dia…; pessoais: cartão de crédito, cartão de débito, compras avulsas, parcelas do carro, financiamentos, empréstimos, consórcios, seguros, farmácia, combustível…). Parcelas do carro, financiamentos e empréstimos abrem os campos de juros; consórcios, os de grupo e cota. O único botão nas telas é Novo lançamento; o tipo é escolhido dentro dele.

A forma de pagamento independe do tipo. Uma conta de água paga no cartão de crédito continua sendo despesa da casa: ao importar o OFX do cartão, o sistema sugere “Conta do sistema paga neste cartão” e dá baixa na conta de água; depois, o pagamento da fatura no extrato do banco quita esse valor sem criar despesa nova. No débito, a baixa vem do extrato do banco.

## Juros e multas

Na baixa, o campo “Juros e multa pagos” registra a parte paga a mais. Se o valor pago for maior que o saldo da conta, a diferença é registrada automaticamente como juros/multa (também na conciliação do extrato, até 30% acima). A tela Juros e multas mostra, por item e por período (mês, ano ou tudo), multa e mora pelas taxas do lançamento, valores pagos a mais e juros embutidos nas parcelas quitadas.

## Navegação

Valores do resumo, alertas, tipos do gráfico, meses da evolução, linhas das listas e movimentos do fechamento são clicáveis e levam à origem (a conta e suas baixas). O botão “← Voltar para …” retorna à tela onde a consulta começou; no celular, o botão voltar do aparelho faz o mesmo.

## Contas fixas e variáveis (repetir todo mês)

Ao lançar uma despesa (manual, boleto ou QR Code Pix), o tipo de gasto mostra todos os submódulos de casa, pessoais e gerais; escolher, por exemplo, Água e esgoto leva o lançamento para Despesas de casa. Em “Repetir todo mês?” escolha conta fixa (mesmo valor) ou conta variável (luz, água, gás — já vêm marcadas assim) e quantos meses lançar. Nas variáveis, os meses seguintes aparecem como “valor estimado”. Quando a conta real chegar, leia o QR Code ou o boleto: o sistema oferece “Atualizar conta prevista” e troca a estimativa pelo valor e vencimento reais, sem criar outra conta. Pelo extrato OFX, a baixa também usa o valor real.

## Contas recorrentes a partir dos extratos

Importe 3 ou 4 meses de OFX de cada conta. Em Fechamento do mês → Conferir recorrências, o sistema lista o que se repete todo mês na mesma conta (mesmo estabelecimento, valor parecido, dia parecido): aluguel, condomínio, internet, luz, água, escola, salário etc. Compras avulsas em dias espalhados não entram. Para cada item você confere descrição, tipo, valor, dia e quantos meses lançar; o sistema cria uma conta por mês. Quando o valor varia, ela entra como estimativa (média dos últimos meses) e, ao importar o extrato do mês, a baixa usa o valor real e ajusta a conta, sem criar outra. O que já está cadastrado aparece como "já cadastrado" e não é lançado de novo. Pagamentos semanais (mais de dois por mês no mesmo lugar) não são tratados como mensais.

## Registrar pagamento e comprovantes

Na tela Início, o botão Registrar pagamento lista as contas em aberto. Escolha a conta, confira data e valor e, se quiser, anexe uma foto ou PDF do comprovante (até 10 MB). O anexo é opcional e vale também para baixas parciais. Os botões Pagar e Receber das listas abrem a mesma tela.

O comprovante fica guardado neste navegador e, com o Google Drive conectado, é enviado como um arquivo separado chamado eemf-comprovante-<id>. Ele não entra no JSON da base nem no GitHub; a baixa guarda só o nome, o tipo e o tamanho. Em Detalhes de uma parcela, Ver comprovante abre o arquivo. Em outro aparelho, o arquivo é baixado do Drive na primeira vez. A exportação em JSON não inclui os arquivos dos comprovantes.

## Teste local

1. Instale Node.js 22 ou 24. Abra o terminal na pasta extraída.
2. Execute `npm start` e abra http://127.0.0.1:8080 no navegador. Não abra index.html por duplo clique.
3. Em Valores a receber, lance sua renda. Use Receber para registrar a entrada. Em Despesas a pagar, registre compromissos. Use Pagar para uma baixa parcial ou total. Uma baixa retroativa exige ajustar o valor ao saldo exibido na data.
4. Para testar a matemática, execute `npm test`. Para o teste de interface, use Chrome instalado, `npm install --no-save --package-lock=false playwright-core` e `node smoke.cjs`. Ele abre um perfil temporário e usa uma porta livre. Nenhuma dependência npm é necessária em produção.

## Publicação pelo GitHub Pages

A cada publicação, troque o marcador de versão `?v=...` (igual em todos os imports dos .js e no index.html) para que celulares e navegadores não usem arquivos antigos do cache de 10 minutos do GitHub Pages.

1. Crie um repositório. Envie à raiz somente index.html, styles.css, app.js, financeEngine.js, autoSync.js, driveSync.js, receipts.js, catalog.js, ofx.js, reconcile.js, codes.js, scanner.js e payslip.js. Não publique backups, credenciais ou o JSON pessoal.
2. Em Settings → Pages → Build and deployment, escolha Deploy from a branch, main, /(root) e Save.
3. Aguarde a publicação, abra o link HTTPS e anote a origem sem caminho. Para https://usuario.github.io/financeiro/ use https://usuario.github.io.
4. Use uma origem exclusiva para as finanças. Projetos no mesmo domínio podem compartilhar localStorage. Alternativamente publique esses treze arquivos como site estático na Vercel sem compilação.

## OAuth e Google Drive

1. No [Google Cloud Console](https://console.cloud.google.com/), crie ou selecione um projeto. Em APIs e serviços → Biblioteca, procure Google Drive API e ative.
2. No Google Auth Platform, configure marca, contatos e público. Para uso pessoal em teste externo, inclua sua conta nos usuários de teste. Em acesso a dados, adicione apenas `https://www.googleapis.com/auth/drive.file`.
3. Em Clientes, crie um cliente OAuth 2.0 do tipo Aplicativo da Web. Em origens JavaScript autorizadas, adicione a origem HTTPS e, para testes, http://127.0.0.1:8080. Use exatamente a origem aberta. O fluxo usa pop-up. Nunca coloque segredo de cliente no frontend.
4. Em Dados e Google Drive, cole o ID terminado em .apps.googleusercontent.com, clique Preparar conexão e depois Conectar ao Google. Autorize a conta correta. Permita pop-ups para o site.
5. Se não houver arquivo e for uma conta nova, use Criar arquivo nesta conta. Arquivos externos ao app podem ficar invisíveis com drive.file.
6. Em outro dispositivo, conecte o mesmo cliente e conta e aguarde o indicador de sincronização.
7. O token fica em memória. A retomada automática está habilitada apenas no endereço publicado. Para outra implantação, configure callback e clientId em driveSync.js, ajuste a verificação de domínio em app.js e registre a URI completa de retorno no cliente Web do Google, incluindo o caminho e a barra final. Para revogar o consentimento use os controles da conta Google.
8. Se houver erro 403, confira a API, consentimento e usuário de teste. Para origin_mismatch confira protocolo, domínio e porta. Se houver duas cópias visíveis de mesmo nome, renomeie a cópia antiga no Drive.

A sincronização relê a versão antes de sobrescrever e confere o conteúdo depois. Isso não cria uma transação atômica. A restauração do Drive preserva a revisão. A importação manual de JSON registra uma revisão. O número de revisão sozinho não determina a cópia mais recente entre dispositivos. O limite de envio nesta implementação é 4,9 MB e a cota local depende do navegador. O JSON e o localStorage estão em texto claro. Não registre número completo de cartão, CVV ou senhas. Evite dispositivos compartilhados. Não limpe os dados do site sem backup.

## Esquema v1

O arquivo de exemplo está vazio. Cada nova instalação gera outro UUID. Valores monetários usam centavos inteiros. Percentuais usam quatro casas decimais implícitas, por exemplo 2% = 20000. Datas civis são AAAA-MM-DD e horários de auditoria são ISO UTC.

| Campo | Conteúdo |
| --- | --- |
| version, id, revision | Versão do formato, UUID da base e número de eventos |
| cards[] | id, name, brand, limit, close, day |
| entries[] | id, category, name, party, issued, due, value, count, mode, rate, fine, daily, card |
| Campos de consórcio | group, quota, bid, awarded |
| payments[] | id, row, date, value |
| audit[] | id, action, target, at |
| accounts[] | id, name, kind (corrente, poupança, cartão, dinheiro), bank, number, card, opening, openingDate |
| transactions[] | Movimentos de extrato: id, account, fitid, date, amount, memo, kind e vínculos (entry, row, payment, card, target, pair) |
| statements[] | Saldos de extrato: id, account, date, balance |
| closings[] | Fechamentos: id, month, at, balances, reopened |

Campos opcionais: entries[].sub (tipo), code (boleto/Pix), deleted e updated; payments[].account, tx, receipt, voided e updated. Registros editados levam updated e, na sincronização, vale a alteração mais recente.

card é UUID ou string vazia. A categoria de receita determina o sentido da operação. Cada parcela tem chave estável UUID-do-lançamento/número e é gerada na leitura, evitando saldo gravado desatualizado. row referencia essa chave. A auditoria registra mutações locais e importações. Não é uma trilha inviolável. IDs repetidos são rejeitados, e lançamentos semelhantes pedem confirmação.

## Critérios financeiros

- O total mensal por vencimento inclui baixas e saldos. A projeção é receitas previstas e realizadas menos despesas, sem saldo anterior. Falta para quitar = máximo entre zero e despesas menos receitas. Não garante caixa disponível antes de cada vencimento. A central considera todas as pendências vencidas e até N dias a partir de hoje, inclusive.
- A média recebida soma baixas de entrada por data e divide por seis meses, incluindo o selecionado e meses sem movimento. A média de juros soma taxa mensal vezes principal de cada parcela do mês e divide pela soma desses principais. Inclui modos percentuais, exclui valores fixos e sem juros. Não equivale ao CET.
- Para principal P, taxa mensal decimal i e n parcelas, simples = P(1 + in), compostos = P(1 + i)^n e fixos = P + valor informado. São montantes finais distribuídos no prazo. Os períodos são mensais inteiros, independentemente da data de emissão. O principal e os juros são divididos separadamente e os centavos restantes vão para as primeiras parcelas.
- Em Price, prestação = Pi / (1 − (1+i)^−n). Juros do período = saldo anterior × i. Amortização = prestação − juros. A última parcela quita o principal restante. Taxa zero usa divisão direta. Operações monetárias de taxa usam razões inteiras BigInt com meio centavo arredondado para cima. Prazos de 1 a 360 parcelas. Sem indexador, IOF, seguros ou amortização extraordinária.
- Multa percentual única sobre a parte aberta após o vencimento. Mora simples por intervalo = saldo contratual aberto × taxa diária × dias corridos. Cada baixa cobre primeiro encargos de atraso, depois juros do contrato e principal. Não há juros sobre a mora. Baixas em ordem cronológica, sem datas futuras ou anteriores à emissão. Use as condições reais do contrato. As taxas iniciais são zero.
- Vencimentos mensais preservam o dia original quando possível. Compra no fechamento entra no ciclo atual. Se o vencimento for anterior ou igual ao fechamento, vence no mês seguinte. O limite reserva todas as parcelas com juros contratuais, sem multa e mora. A fatura agrega compras e a baixa é por parcela. Não lance a fatura novamente. Não há ajuste por feriados ou regras particulares de emissor.
- Lance e contemplação são registros de acompanhamento. Não reduzem automaticamente o saldo. Registre as baixas conforme o extrato. Para corrigir um lançamento, abra Detalhes → Editar lançamento. A exclusão é lógica: o registro fica marcado como excluído, as baixas são estornadas e os movimentos de extrato ligados voltam a ficar pendentes.

## Referências

[Cartões no YNAB](https://support.ynab.com/en_us/credit-card-payments-a-guide-r1_506Q1j) · [Banco Central e Price](https://bcb.gov.br/meubc/faqs/p/qual-o-objetivo-do-calculo-do-financiamento-com-prestacoes-fixas) · [Dinero.js](https://www.dinerojs.com/) · [Google Identity](https://developers.google.com/identity/oauth2/web/guides/use-token-model) · [Escopos Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads) · [Apps Script Web Apps](https://developers.google.com/apps-script/guides/web) · [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## Checklist de aceitação

- [ ] Conferir que R$ 100,00 em três parcelas resulta em 33,34 + 33,33 + 33,33.
- [ ] Simular mês curto, fechamento, multa, mora e pagamento parcial.
- [ ] Conferir entradas previstas e recebidas, filtros e alertas de 3, 7 e 15 dias.
- [ ] Recarregar, exportar e reimportar uma base de teste.
- [ ] Conferir temas e telas em celular e computador.
- [ ] Na conta autorizada, criar o arquivo, atualizar e restaurar em outro navegador.
- [ ] Verificar conflito entre versões e recuperação após expiração do token.
