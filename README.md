# Central Esports

Agenda e resultados de **CS2, League of Legends, Valorant, Deadlock** e outros jogos num só lugar, sempre no **horário de Brasília**.

- Atualização automática a cada ~30 min (sem cadastrar nada à mão)
- Filtros por jogo, campeonato, equipe e data; equipes favoritas
- Links das transmissões oficiais
- Instalável como aplicativo no Windows 10/11 (Edge ou Chrome), funciona offline com os últimos dados
- Custo zero: GitHub (Pages + Actions) e plano gratuito da PandaScore

```
GitHub Actions (a cada 30 min)
  ├─ PandaScore  → CS2, LoL, Valorant, Dota 2, R6, Overwatch…
  ├─ Liquipedia  → Deadlock
  └─ gera app/data/matches.json e publica o app no GitHub Pages
                     │
                     ▼
  App (HTML/CSS/JS, ~160 KB) aberto no navegador ou instalado como aplicativo
```

---

## Instalação (uma vez, ~15 minutos)

### 1. Token da PandaScore
1. Crie uma conta gratuita em <https://app.pandascore.co/signup>.
2. No painel, copie o seu **Access token** (guarde-o; ele é pessoal).

### 2. Repositório no GitHub
1. Crie uma conta gratuita em <https://github.com> (se ainda não tiver).
2. Clique em **New repository**:
   - Nome: por exemplo `central-esports`
   - Visibilidade: **Public** (necessário para o GitHub Pages gratuito; o token fica protegido mesmo assim)
   - Marque **Add a README file** e clique em **Create repository**.

### 3. Guardar o token como segredo
No repositório: **Settings → Secrets and variables → Actions → New repository secret**
- Name: `PANDASCORE_TOKEN`
- Secret: cole o token da PandaScore → **Add secret**

### 4. Ativar o GitHub Pages
**Settings → Pages → Build and deployment → Source:** escolha **GitHub Actions**.

### 5. Enviar os arquivos
1. Na página inicial do repositório: **Add file → Upload files**.
2. Arraste **todo o conteúdo** desta pasta (`app`, `scripts`, `.github`, `package.json`, `README.md`, `.gitignore`).
   Confira se a pasta **`.github`** foi junto — sem ela a atualização automática não funciona.
3. Clique em **Commit changes**.

### 6. Primeira atualização
1. Abra a aba **Actions**. Se aparecer um aviso, clique para habilitar os workflows.
2. O envio dos arquivos já dispara a primeira execução de **"Atualizar partidas e publicar"**. Se não disparar, clique nele → **Run workflow**.
3. Quando ficar verde (✔, ~1 min), o app estará em:
   **`https://SEU-USUARIO.github.io/central-esports/`**

### 7. Instalar como aplicativo
Abra o endereço acima no **Edge** ou **Chrome** e clique em **Instalar app** (botão no topo do app ou ícone ⊕ na barra de endereço).
Ele ganha ícone no Menu Iniciar e abre em janela própria. Para fixar: clique direito no ícone da barra de tarefas → **Fixar**.

---

## Backup e restauração

| O quê | Onde fica | Como restaurar |
|---|---|---|
| Código do app | No repositório do GitHub (com histórico de todas as versões) | Nada a fazer: é só abrir o endereço em qualquer PC |
| Cópia extra no Google Drive | Repositório → **Code → Download ZIP** → salvar no Drive | Subir o ZIP num repositório novo (passos 2 a 5) |
| Seus jogos e favoritas | No navegador de cada PC | No app: ⚙ **Configurações → Exportar preferências** (salve no Drive) e, no outro PC, **Importar preferências** |
| Token da PandaScore | Segredo do GitHub (não é baixado no ZIP) | Copiar de novo no painel da PandaScore |

---

## Uso no dia a dia

A tela tem três áreas:

- **Barra lateral (esquerda):** escolha o jogo (com número de partidas e quantas estão ao vivo) e veja suas **equipes favoritas** com a próxima partida de cada uma. Clique numa favorita para ver só os jogos dela.
- **Centro:** busca por equipe ou campeonato no topo; faixa de **dias** (com quantidade de jogos por dia; o ícone de calendário escolhe qualquer data); abas **Todas / Ao vivo / Próximas / Encerradas**. As partidas ficam agrupadas por **campeonato**, com os grupos que têm jogos ao vivo ou favoritas primeiro.
  - Clique numa partida para ver **todas as transmissões**, fase, formato, data completa e os botões **Favoritar** e **Ver só este campeonato**.
  - O botão de transmissão na própria linha abre a transmissão principal.
- **Coluna direita (telas largas):** **Ao vivo agora** e **Próximas das favoritas**. Clique para ir direto à partida.

Em telas menores, a barra lateral vira uma fileira de jogos no topo e a coluna direita é ocultada.

Atalhos: **/** busca · **← →** dia anterior/próximo · **R** atualiza · **Esc** limpa a busca.

O app busca dados novos sozinho a cada 5 minutos enquanto está aberto. Para forçar uma coleta nova no servidor: **Actions → Atualizar partidas e publicar → Run workflow**.

---

## Manutenção e melhorias

Tudo é JavaScript puro, sem dependências e sem etapa de compilação. Dá para editar pelo próprio site do GitHub (ícone de lápis no arquivo); a publicação é automática.

| Quero… | Arquivo |
|---|---|
| Adicionar/renomear um jogo ou mudar sua cor | `app/js/games.js` |
| Mudar os jogos ativados por padrão | `DEFAULT_ENABLED` em `app/js/games.js` |
| Usar a Liquipedia para outro jogo | campo `liquipedia: 'nome-da-wiki'` do jogo em `app/js/games.js` |
| Mudar visual | `app/css/styles.css` |
| Mudar comportamento da tela | `app/js/app.js` |
| Mudar dias coletados (padrão: 3 para trás, 14 à frente) | `scripts/collect.mjs` |
| Mudar frequência da coleta | `cron` em `.github/workflows/atualizar.yml` |

### Testar no seu PC (opcional)
Requer [Node.js](https://nodejs.org) 20+.

```powershell
node scripts/make-demo.mjs      # dados de exemplo
node scripts/serve.mjs          # abre em http://localhost:8080
$env:PANDASCORE_TOKEN = "seu-token"; node scripts/collect.mjs   # coleta real
```

---

## Solução de problemas

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Aviso "Dados de exemplo" | A coleta ainda não rodou | Passo 6 |
| Aviso "Fonte com problema: PandaScore" | Token ausente/errado ou limite atingido | Conferir o segredo `PANDASCORE_TOKEN` (passo 3) |
| Aviso "Os dados não são atualizados há…" | Workflow falhou ou foi pausado | Aba **Actions**: veja o erro; se estiver pausado, clique em **Enable workflow** |
| Workflow falha em "Publicar no GitHub Pages" | Pages não configurado | Passo 4 |
| Jogo sem partidas | Sem campeonatos no período, ou jogo desativado | ⚙ Configurações |

## Limitações conhecidas

- **Atraso de até ~30 min** no status "ao vivo" e nos placares (a coleta é periódica; o GitHub às vezes atrasa execuções agendadas em horários de pico).
- **Deadlock** depende da Liquipedia (comunidade): cobertura boa dos torneios, mas pode haver atraso no lançamento de resultados.
- O plano gratuito da PandaScore não inclui estatísticas detalhadas ao vivo (rounds, mapas em tempo real).
- O GitHub pausa tarefas agendadas após 60 dias sem commits; o workflow cria um commit vazio a cada ~45 dias para evitar isso.

## Créditos
Dados de [PandaScore](https://pandascore.co) e [Liquipedia](https://liquipedia.net) (conteúdo sob [CC-BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)).
Uso pessoal e não comercial.
