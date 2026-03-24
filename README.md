# ADB Web Debugger & App Installer

Interface web para debugar Android via WiFi e instalar/atualizar APKs direto do navegador.

![Node.js](https://img.shields.io/badge/Node.js-18+-green) ![Platform](https://img.shields.io/badge/Platform-macOS-blue) ![License](https://img.shields.io/badge/License-MIT-yellow)

## O que faz

- **Parear e conectar** dispositivo Android via WiFi (sem cabo USB)
- **Logs em tempo real** com filtros por nível (Error, Warn, Info, Debug) e texto
- **Instalar/atualizar APKs** com um clique — escolhe a pasta, lista os APKs, instala o mais novo
- **Remover + reinstalar** automático quando a assinatura do APK muda
- **Espelhar tela** via scrcpy (opcional)
- **Cache de configurações** — IP, porta, pasta de APKs ficam salvos entre sessões

---

## Pré-requisitos

### 1. Node.js (v18+)

```bash
# Verificar se já tem
node -v

# Se não tiver, instalar via Homebrew
brew install node
```

### 2. ADB (Android Debug Bridge)

```bash
# Instalar via Homebrew
brew install android-platform-tools

# Verificar instalação
adb version
```

> **Importante:** O projeto espera o ADB em `/opt/homebrew/bin/adb` (padrão do Homebrew no Apple Silicon).
> Se o seu ADB está em outro caminho, edite a linha `const ADB = '...'` no `server.js`.
>
> Para descobrir o caminho:
> ```bash
> which adb
> ```

### 3. scrcpy (opcional — para espelhar tela)

```bash
brew install scrcpy
```

---

## Instalação

```bash
# Clonar o repositório
git clone https://github.com/edimarformentin/ADB_WEB-UPDATE-APP.git
cd ADB_WEB-UPDATE-APP

# Instalar dependências
npm install

# Iniciar o servidor
npm start
```

Acesse **http://localhost:3333** no navegador.

---

## Como conectar um Android pela primeira vez

### Passo 1 — Ativar Opções do Desenvolvedor

1. No celular, vá em **Configurações → Sobre o telefone**
2. Toque **7 vezes** no **Número da versão** (ou "Número de compilação")
3. Vai aparecer: *"Você agora é um desenvolvedor!"*

### Passo 2 — Ativar Depuração sem fio

1. Vá em **Configurações → Opções do desenvolvedor**
2. Ative **Depuração USB** (precisa estar ligado)
3. Ative **Depuração sem fio**
4. Toque em **Depuração sem fio** para entrar nas configurações

### Passo 3 — Parear o dispositivo (só na primeira vez)

1. Dentro de "Depuração sem fio", toque em **Parear dispositivo com código de pareamento**
2. O Android vai mostrar:
   - Um **código de pareamento** (6 dígitos)
   - Um **IP e porta** (ex: `192.168.0.32:37123`)
3. Na interface web (Tab **1. Parear**):
   - Cole o **IP** (ex: `192.168.0.32`)
   - Cole a **Porta de pareamento** (ex: `37123`)
   - Cole o **Código** (ex: `942054`)
   - Clique **Parear**

> **Atenção:** O código e a porta de pareamento mudam toda vez que você abre a tela.
> Seja rápido — o código expira em ~1 minuto.

### Passo 4 — Conectar

1. Volte para a tela principal de **Depuração sem fio**
2. No topo, anote o **IP e porta** exibidos (ex: `192.168.0.32:46579`)
   - **Esta porta é diferente** da porta de pareamento!
3. Na interface web (Tab **2. Conectar**):
   - Cole o **IP** (ex: `192.168.0.32`)
   - Cole a **Porta de conexão** (ex: `46579`)
   - Clique **Conectar**
4. O indicador no topo deve ficar **verde**

> **Dica:** Depois de pareado uma vez, nas próximas vezes só precisa repetir o Passo 4 (conectar).
> O IP e porta de conexão ficam salvos automaticamente.

### Passo 5 — Pronto!

Agora você pode:
- **Tab 3 (Debug):** Ver logs em tempo real do dispositivo
- **Tab 4 (APK):** Instalar e atualizar apps

---

## Funcionalidades

### Tab 1 — Parear
Pareamento WiFi via código. Só precisa fazer uma vez por rede.

### Tab 2 — Conectar
Conecta ao dispositivo já pareado. IP e porta ficam salvos.

### Tab 3 — Debug (Logs)
- **App específico** — filtra logs só do pacote (ex: `com.meuapp`)
- **Apenas erros** — mostra todos os erros do sistema (`*:E`)
- **Todos os logs** — logcat completo
- Filtros por nível (Error, Warn, Info, Debug) e texto livre
- Caixa de erros separada com botão "Copiar erros"

### Tab 4 — APK (Instalar/Atualizar)
- **Procurar...** — abre o Finder para selecionar a pasta de APKs
- **Listar APKs** — mostra todos os `.apk` da pasta, mais novo primeiro
- **Instalar APK mais novo** — pega o mais recente e instala
- **Remover antes de instalar** — faz `uninstall` + `install` (para troca de assinatura)
- **Auto-retry** — se a instalação falhar por assinatura incompatível, remove e reinstala automaticamente

---

## Troubleshooting

### "ADB não encontrado"
```bash
# Verificar caminho
which adb

# Se for diferente de /opt/homebrew/bin/adb, editar server.js:
# const ADB = '/seu/caminho/adb'
```

### "Dispositivo não aparece"
- Celular e computador devem estar na **mesma rede WiFi**
- Verifique se **Depuração sem fio** está ativada
- Tente parear novamente (o código expira rápido)

### "Porta de conexão mudou"
- A porta de conexão pode mudar quando o celular reinicia ou troca de rede
- Verifique a porta atual em: **Configurações → Opções do desenvolvedor → Depuração sem fio**

### "INSTALL_FAILED_UPDATE_INCOMPATIBLE"
- Assinatura do APK mudou (ex: debug vs release)
- O sistema tenta resolver automaticamente removendo e reinstalando
- Se persistir, marque **"Remover app antes de instalar"** e preencha o pacote

### Logs não aparecem no Debug
- Verifique se o dispositivo está conectado (indicador verde)
- Para "App específico", confirme que o pacote está correto e o app está aberto no celular

---

## Stack

- **Backend:** Node.js + Express + WebSocket
- **Frontend:** HTML puro (sem framework)
- **ADB:** Android Debug Bridge via WiFi
- **scrcpy:** Espelhamento de tela (opcional)

---

## Estrutura

```
├── server.js      # Servidor Express + WebSocket + endpoints ADB
├── index.html     # Interface web completa
├── package.json   # Dependências (express, ws)
└── .gitignore     # Ignora node_modules e config local
```
