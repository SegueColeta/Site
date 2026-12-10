# Segue Coleta — Administração

Painel administrativo React com Vite, conectado à mesma API usada pelo aplicativo.

## Iniciar pelo terminal do VS Code

Na primeira execução, abra esta pasta no VS Code e instale as dependências no terminal integrado:

```powershell
npm install
npm run dev
```

O Vite mostra no terminal o link local, normalmente `http://localhost:5173`, e o endereço da rede local para abrir em outro dispositivo. Deixe o terminal aberto enquanto usa o site; pressione `Ctrl+C` para encerrá-lo. Depois da instalação inicial, também pode iniciar pela tarefa `Site: iniciar painel React` no VS Code.

Na tela de login, informe o endereço da API. Use `http://127.0.0.1:8000` se a API estiver rodando neste computador. Em outro dispositivo, informe o IP da máquina onde a API está rodando. O navegador precisa conseguir alcançar a API e o CORS dela precisa permitir a origem do site.

O servidor escuta na rede local (`--host 0.0.0.0`). A porta padrão é 5173; para escolher outra, use:

```powershell
npm run dev -- --port 5180
```
