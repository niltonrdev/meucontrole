# Importação do Finanças

O MeuControle **não** recebe lançamentos por API. O Nilton, logado com o Google, cola o texto (ou escolhe um arquivo `.csv` / `.txt`) gerado pelo Finanças **depois** de confirmar valor, categoria e itens no chat (RN-12). A gravação usa a sessão dele no navegador; não há chave, conta de serviço nem credencial nova.

## Formato

Uma linha por lançamento, campos separados por ponto e vírgula:

```
id;data;valor;tipo;categoria;forma_pagamento;conta;descricao;reembolso_a_receber;itens
```

| Campo | Obrigatório | Conteúdo |
|---|---|---|
| `id` | sim | Identificador único gerado pelo Finanças (mínimo 8 caracteres). Reenvio com o mesmo `id` **não duplica**. |
| `data` | sim | `AAAA-MM-DD` (fuso America/Sao_Paulo). |
| `valor` | sim | Reais com vírgula ou ponto decimal (`18,50` ou `18.50`). |
| `tipo` | sim | `entrada`, `saida`, `transferencia` ou `ajuste`. |
| `categoria` | saída: sim | `comida_fora`, `mercado`, `transporte`, `lazer` ou `outros` (RN-11). |
| `forma_pagamento` | saída: sim | `debito_pix_bb` ou `credito_mercado_pago` (RN-11). |
| `conta` | sim | `bb`, `nubank-pj` ou `mercado-pago`. Transferência: `origem>destino` (ex.: `nubank-pj>mercado-pago`). |
| `descricao` | não | Texto livre. |
| `reembolso_a_receber` | sim | `nao` se não houver. Se houver, o **valor em reais** até o total do gasto (ex.: `60,00`). `sim` sozinho não basta. O app grava o gasto e uma entrada prevista vinculada (RN-06). |
| `itens` | não | Vazio se não houver. Senão `nome:valor` separados por `\|`. A soma precisa ser igual ao total, ao centavo (RN-16). |

A primeira linha pode ser o cabeçalho acima; ela é ignorada. Linhas vazias e linhas que começam com `#` também.

Colunas extras (opcionais), nesta ordem, depois de `itens`: `situacao` (`prevista` ou `recebida`), `origem_entrada` (`salario`, `esposa`, `servico`, `reembolso`), `conta_destino`. Se a entrada não informar situação/origem, o app assume **recebida** e origem **servico** (o Finanças já confirmou o lançamento).

## Exemplo fictício

```
id;data;valor;tipo;categoria;forma_pagamento;conta;descricao;reembolso_a_receber;itens
fin-almoco-20261112;2026-11-12;32,00;saida;comida_fora;debito_pix_bb;bb;almoço;nao;
fin-mercado-20261112;2026-11-12;18,50;saida;mercado;debito_pix_bb;bb;Mercado;nao;leite:6,00|banana:6,00|gatorade:6,50
fin-pix-20261113;2026-11-13;200,00;transferencia;outros;;nubank-pj>mercado-pago;Pix interno;nao;
fin-jantar-20261114;2026-11-14;100,00;saida;comida_fora;debito_pix_bb;bb;jantar com reembolso;60,00;
```

Nenhum dos identificadores ou valores acima é dado real.

## Como usar no app

1. Entrar com Google.
2. Aba **Importar do Finanças**.
3. Colar o texto ou escolher o arquivo.
4. Revisar a prévia: linhas válidas, erros (campos, RN-11, RN-16) e ids já existentes (ignorados).
5. Confirmar. Só então o app grava. Os indicadores do ciclo são recalculados em seguida.

## Evolução futura: API autenticada

Uma API (Cloud Function ou rota autenticada) permitiria o Finanças enviar o lançamento já confirmado sem copiar arquivo. Isso exigiria, no mínimo:

- um endpoint autenticado (não público) no mesmo projeto Firebase/Vercel;
- identidade do Finanças (token de usuário do Nilton, ou conta de serviço com regras de Firestore publicadas para esse caminho);
- segredos fora do repositório e do chat;
- atualização das regras do Firestore para aceitar essa escrita sem o navegador do Nilton.

Nada disso está implementado: o app continua estático e a única escrita de lançamento importado é a do Nilton logado.

## Regras do Firestore precisam estar publicadas

O repositório **não publica** as regras sozinho (o CI só roda os testes no emulador e a Vercel só serve o site estático). Sempre que `firestore.rules` mudar, o Nilton precisa publicar a versão nova: console do Firebase > Firestore Database > Regras > colar o conteúdo de `firestore.rules` > Publicar (ou `firebase deploy --only firestore:rules`). Se as regras publicadas forem mais antigas, a importação grava só os lançamentos que a versão antiga aceita e para com "Missing or insufficient permissions." no primeiro recusado (por exemplo, entradas e transferências, que usam `situacao`, `origemEntrada` e `contaDestinoId`). Reimportar o mesmo arquivo depois é seguro: ids já gravados são ignorados.
