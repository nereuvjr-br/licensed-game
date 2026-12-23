# Doce do Lic

O Lic está pré-diabético, o médico cortou o doce de leite, e a sua missão é ajudar esse homem a se ferrar. Nove joguinhos de navegador, com ranking conferido pelo servidor. A história é de mentira; o ranking, não.

**Jogue em [licensed.nereujr.com.br](https://licensed.nereujr.com.br)**, no computador ou no celular.

![Tela inicial com os nove jogos](docs/inicio.jpg)

## Os jogos

| Jogo | Como é |
|---|---|
| **Labirinto** | 10 fases comendo doce e fugindo das formigas |
| **Cobrinha 1** | A clássica: parede mata, uma vida, 9 níveis de velocidade |
| **Cobrinha 2** | Atravessa as bordas, 6 fases com obstáculos e pote bônus |
| **Chuva de Doce** | Pegar os doces que caem e desviar das formigas |
| **Lic Voador** | Um toque, um pulo, entre colheres de pau |
| **Corrida do Lic** | Corrida sem fim pulando formigueiros e panelas |
| **Quebra-Potes** | Bolinha e tábua, 8 fases |
| **Torre de Potes** | Empilhar sem deixar sobrar |
| **Invasão das Formigas** | 10 ondas de formigas |

Cada jogo tem seu ranking. No geral, o 1º lugar de cada jogo vale 10 pontos, o 2º vale 9, até o 10º, que vale 1. Conta o melhor resultado de cada nome.

## Rodar no seu computador

Precisa do Node 24 ou mais novo. Não há dependências para instalar.

```sh
npm start        # http://localhost:3000
npm test
```

O ranking fica em `data/ranking.db` (SQLite), criado na primeira vez.

## Como a pontuação é protegida

- O navegador nunca envia pontos. Ele envia só as teclas e o momento de cada uma.
- O servidor roda o mesmo motor com essas teclas e calcula os pontos. Mudar variáveis no DevTools só muda a tela do próprio jogador.
- Acelerar o jogo, voltar atrás em jogadas ou passar de 90 s de pausa no total tira a partida do ranking.
- Cada partida tem ID e semente do servidor e só pode ser registrada uma vez.

Limite conhecido: um robô que aperte teclas válidas em tempo real, jogando bem, é indistinguível de uma pessoa.

## Organização

```
server.js              servidor HTTP, API, ranking e conferência das partidas
public/                tudo que vai para o navegador
  js/engine.js         motor do Labirinto        js/levels.js   mapas
  js/snake.js          motor das Cobrinhas
  js/arcade.js         motores dos seis jogos de ação
  js/games.js          lista de motores, usada também pelo servidor
  js/info.js           nome e descrição de cada jogo, na tela e nos buscadores
  js/modes.js          regras, controles e visual de cada jogo
  js/render*.js        desenho no canvas
  js/main.js           telas, controles e laço da partida
  js/net.js            envio das teclas
test/                  testes (node --test)
tools/pix.py           gera o botão de contribuição por Pix
tools/miniaturas.mjs   refaz as imagens dos cartões
deploy.sh              publica por SSH em um servidor com Docker
```

Os motores rodam no navegador e no servidor e precisam dar o mesmo resultado nos dois. Por isso não usam `Math.random`, `Math.sin` e afins.

**Para ajustar:** a dificuldade do Labirinto está em `TUNING` (`engine.js`), a das Cobrinhas em `V1` e `V2` (`snake.js`) e a dos demais em `arcade.js`. `npm test` recusa mapa com beco ou área inalcançável.

## Publicar o seu

O Docker sobe dois contêineres: o jogo, sem porta aberta, e um túnel da Cloudflare.

1. Copie `.env.example` para `.env` e preencha o token do túnel, o endereço do site e o servidor.
2. Na Cloudflare, aponte o endereço público do túnel para `http://game:3000`.
3. Rode `bash deploy.sh`.

O ranking fica no volume `ranking` e sobrevive a novas publicações. Publicar encerra as partidas em andamento.

**Atenção ao Pix:** o botão "Contribuir com Pix" vem com a chave do autor do jogo. Para usar a sua, preencha as variáveis `PIX_*` no `.env` e rode `python tools/pix.py` (precisa do `reportlab`). Para tirar o botão, apague a pasta `public/pix`.

## Autor

Feito por **Nereu Vieira Jr.**, Especialista em TI e Desenvolvedor Full Stack em Campina Grande, PB.
[Site](https://www.nereujr.com.br/) · [LinkedIn](https://www.linkedin.com/in/nereu-vieira-jr-b8680538a/) · [GitHub](https://github.com/nereuvjr-br)

## Licença

Código aberto sob a licença [MIT](LICENSE): pode copiar, modificar e publicar a sua versão, **mantendo o aviso de autoria**, com o nome de Nereu Jr, nas cópias do código.

Se publicar um jogo feito a partir deste, peço também que cite na página:

> Baseado em [Doce do Lic](https://github.com/nereuvjr-br/licensed-game), de Nereu Jr

A imagem do Licensed (`public/assets/` e as que aparecem em `docs/`) **não** está incluída: para usar o jogo com outro personagem, troque `lic.webp` (corpo) e `lic-rosto.webp` (rosto).
