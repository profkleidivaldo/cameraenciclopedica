# 📷 Câmera Enciclopédica

Aplicativo (PWA) em que o estudante fotografa um bicho, uma planta ou um objeto, uma IA escreve um **verbete de enciclopédia**, o estudante **revisa e corrige** o texto e, ao enviar, ficam registrados a **foto**, o **verbete** e o **autor**.

- **Aplicativo:** hospedado no GitHub Pages (gratuito).
- **Servidor:** Google Apps Script (guarda a chave da IA, chama o Gemini, salva no Drive e na Planilha).
- **Estudantes:** não precisam de conta Google. Só digitam o nome.

---

## ⚠️ Leia antes de usar com estudantes

Ao montar este projeto, li os [Termos Adicionais da API Gemini](https://ai.google.dev/terms) e encontrei pontos que você precisa conhecer **antes** de colocar crianças para usar:

1. **Idade.** Os termos dizem que é preciso ter 18 anos ou mais para usar a API e proíbem usá-la em aplicativos "direcionados a menores de 18 anos ou que provavelmente serão acessados por eles". A página não lista exceção para escolas.
2. **Camada gratuita e dados.** No uso gratuito, o Google pode usar o que é enviado (as fotos e os textos) para melhorar seus produtos, e **revisores humanos podem ler** esse conteúdo. Os termos pedem para **não enviar informações pessoais, sensíveis ou confidenciais**.

O que isso significa na prática: o aplicativo funciona, mas **usá-lo diretamente com crianças na camada gratuita do Gemini pode violar esses termos**. Não sou advogado e os termos mudam, então vale confirmar com a direção da escola e ler o texto atual. Caminhos possíveis:

- **Modo adulto no controle:** o(a) professor(a) opera o aplicativo e os estudantes participam escolhendo o objeto, conferindo e corrigindo o texto. É preciso verificar se isso se encaixa nos termos.
- **Outro serviço de IA**, cujos termos permitam uso educacional com menores sob supervisão. A chamada à IA está isolada em uma única função (`chamarGemini_`, no `Code.gs`), então trocar de provedor é um ajuste pequeno.
- **Autorização dos responsáveis** e alinhamento com a escola (LGPD), independentemente da IA escolhida.

Em qualquer caso: peça aos estudantes para **não fotografarem pessoas** (a IA recusa, mas a foto já foi enviada ao Google nesse momento) e use **só o primeiro nome** como autoria.

---

## O que tem nesta pasta

```
camera-enciclopedica/
├── index.html, style.css, app.js     ← o aplicativo
├── config.js                         ← ÚNICO arquivo que você edita (endereço do servidor)
├── manifest.json, sw.js, icons/      ← tornam o app instalável (PWA)
└── apps-script/
    ├── Code.gs                       ← servidor (cole no Apps Script)
    └── appsscript.json               ← configurações do Apps Script
```

---

## Passo a passo

### 1. Criar a chave do Gemini
1. Entre em <https://aistudio.google.com> com a sua conta Google.
2. Crie uma **chave de API** e copie.
3. Confira em <https://aistudio.google.com/rate-limit> quais modelos e quantos pedidos por minuto/dia estão liberados na camada gratuita (esses números mudam e variam por modelo).

O código usa por padrão o modelo `gemini-3.5-flash-lite`. Se ele não estiver liberado para você, ou se quiser textos melhores, troque pela propriedade `GEMINI_MODEL` (passo 2), por exemplo `gemini-3.6-flash`. A lista atual está em <https://ai.google.dev/gemini-api/docs/models>.

### 2. Criar o servidor no Apps Script
1. Abra <https://script.google.com> → **Novo projeto**.
2. Apague o código de exemplo e cole todo o conteúdo de `apps-script/Code.gs`.
3. Clique na engrenagem **Configurações do projeto** → marque **Mostrar arquivo de manifesto "appsscript.json" no editor**. Volte ao Editor, abra `appsscript.json` e cole o conteúdo do arquivo `apps-script/appsscript.json`.
4. Em **Configurações do projeto → Propriedades do script → Adicionar propriedade**:
   - nome `GEMINI_API_KEY`, valor: a chave do passo 1.
   - (opcional) nome `GEMINI_MODEL`, valor: o modelo desejado.
5. No Editor, escolha a função **`configurar`** → **Executar** → autorize. (Se aparecer "app não verificado": **Avançado → Acessar (não seguro)**. É o seu próprio script.) No registro de execução aparecem os links da **pasta** e da **planilha** criadas.
6. Escolha a função **`testarGemini`** → **Executar**. No registro, o código HTTP deve ser **200**.
7. **Implantar → Nova implantação → tipo "App da Web"**:
   - *Executar como:* **Eu**
   - *Quem pode acessar:* **Qualquer pessoa**
   - Clique em **Implantar** e **copie o URL** (termina em `/exec`).
8. Teste: abra o URL no navegador. Deve aparecer `{"ok":true,"mensagem":"Câmera Enciclopédica funcionando."}`.

> Se "Qualquer pessoa" não aparecer, o administrador do domínio Google da escola bloqueou. Use uma conta Google pessoal ou peça a liberação.

### 3. Publicar o aplicativo no GitHub Pages
1. Crie um repositório no GitHub (público, para usar o Pages gratuito).
2. Envie os arquivos da pasta (`index.html`, `style.css`, `app.js`, `config.js`, `manifest.json`, `sw.js` e a pasta `icons`). A pasta `apps-script` é opcional no repositório; ela não tem nenhum segredo.
3. **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save**.
4. Em cerca de 1 minuto o endereço fica no ar: `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

### 4. Ligar o aplicativo ao servidor
Edite `config.js` no GitHub e cole o URL do passo 2.7:

```js
API_URL: "https://script.google.com/macros/s/AKfy.../exec",
```

### 5. Testar e instalar nos celulares
- Abra o endereço no celular, tire uma foto, crie e envie um verbete. Confira se a foto apareceu na pasta do Drive e a linha na planilha.
- **Android (Chrome):** menu ⋮ → *Instalar app*.
- **iPhone (Safari):** Compartilhar → *Adicionar à Tela de Início*.

---

## Como funciona para o estudante

1. **Foto:** toca em *Tirar foto*. O app corrige a rotação, reduz e comprime a imagem sozinho. O estudante não vê nada disso.
2. **Nome** (e turma, opcional). Pode escrever *"Você sabe o que é?"* para ajudar a IA.
3. **Revisão obrigatória:** o verbete aparece em campos editáveis, com o aviso *"A IA pode errar!"*. Quando a IA não tem certeza, aparece um aviso amarelo. Há sugestões de **"Para conferir"** em livros e sites confiáveis. O botão *Enviar* só liga depois que o estudante marca *"Eu li e conferi"*.
4. Se a IA errou o objeto, o botão **"Não é isso! Tentar de novo"** volta à foto para ele dizer o que acha que é.
5. **Enciclopédia:** aba com todos os verbetes (busca, foto, texto completo e crédito: *"escrito por Ana, com ajuda de IA, revisado pelo(a) estudante"*).

### Regras do verbete (já no prompt)
Título no singular, definição logo no início, linguagem impessoal e na terceira pessoa, sem opinião, 3 a 4 seções adequadas à categoria (animal, planta, objeto, alimento…), nome científico só quando há certeza, "ver também", sugestões de conferência e honestidade sobre identificação incerta. Para alterar as regras, edite o texto `INSTRUCAO_SISTEMA` no `Code.gs`.

---

## Onde ficam os dados

- **Fotos:** pasta *Câmera Enciclopédica - Fotos* no seu Drive (compartilhadas "qualquer pessoa com o link", necessário para a galeria; não ficam listadas publicamente).
- **Verbetes:** planilha *Câmera Enciclopédica - Verbetes*, uma linha por verbete:

| Coluna | O que é |
|---|---|
| `autor`, `turma`, `data_hora` | quem, de qual turma e quando |
| `titulo`, `categoria` | do verbete |
| `verbete_texto` | texto final em formato legível |
| `verbete_ia_json` / `verbete_json` | versão original da IA / versão final do estudante |
| `estudante_editou` | **sim/não**: se o estudante mudou algo em relação à IA |
| `aprovado` | usada se você ligar a moderação (veja abaixo) |
| `imagem_link` | link da foto |

---

## Ajustes no começo do `Code.gs`

| Constante | Para que serve |
|---|---|
| `MOSTRAR_ENCICLOPEDIA` | `false` esconde a galeria do app (os dados continuam sendo salvos) |
| `EXIGIR_APROVACAO` | `true` = só aparece na galeria o que você marcar `sim` na coluna `aprovado` |
| `LIMITE_DIARIO_GERAR` / `LIMITE_DIARIO_SALVAR` | teto diário que protege a cota gratuita e o seu Drive |
| `LIMITE_LISTA` | quantos verbetes aparecem na galeria |

Depois de mudar o `Code.gs`: **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar** (o URL continua o mesmo).

## Proteções já incluídas
A chave da IA fica só no Apps Script (nunca no GitHub) · limite diário · textos de estudantes e da IA nunca são executados como código na página · nomes que começam com `=` não viram fórmula na planilha · só JPEG verdadeiro é aceito · a IA é instruída a recusar pessoas e conteúdo impróprio e há filtros de segurança ligados · envios repetidos por falha de internet não duplicam o verbete.

**Atenção:** o URL do Apps Script não é uma senha. Quem o conhecer pode usá-lo (por isso o limite diário) e ler a galeria. Se quiser mais controle, use `EXIGIR_APROVACAO = true` ou `MOSTRAR_ENCICLOPEDIA = false`.

---

## Quando algo der errado

| O que aparece | Causa provável | O que fazer |
|---|---|---|
| "O aplicativo ainda não foi configurado" | `config.js` sem o URL | passo 4 |
| "Não consegui falar com a enciclopédia" | implantação sem "Qualquer pessoa", URL errado ou sem internet | abra o URL `/exec` no navegador; deve mostrar `"ok":true` |
| "O servidor ainda não está configurado" | chave ausente/inválida ou modelo indisponível | rode `testarGemini` e leia o registro; troque `GEMINI_MODEL` |
| "A IA está muito ocupada" | limite de pedidos por minuto da camada gratuita | esperar um minuto; fazer a turma trabalhar em grupos ou turnos |
| Fotos não aparecem na enciclopédia | o domínio bloqueia compartilhamento por link | use conta pessoal ou peça a liberação |
| Mudei o site e o celular mostra a versão antiga | cache do app instalado | em `sw.js`, troque `v1` por `v2` |

## Ideias para depois
Exportar os verbetes da turma como PDF/livro · painel do professor para aprovar/corrigir · fila offline para enviar quando voltar a internet · trocar o provedor de IA.
