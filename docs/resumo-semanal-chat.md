# Resumo semanal para o chat

O MeuControle **não** envia mensagem, não chama API externa e não usa webhook nem credencial. No fechamento de domingo (seção 8), a rotina dos assistentes do Nilton cola o texto gerado no app.

## No app

Na tela **Resumo semanal**, o botão **Copiar resumo para o chat** monta o texto com os **mesmos números da tela** (função `textoResumoChat` em `js/resumo.js`).

Ao copiar pela primeira vez, o app registra no documento do usuário (`resumosSemanaisEnviados`, chave = segunda-feira da semana) a data/hora. Se já foi enviado, a tela mostra “Resumo desta semana já enviado em …”. Na **segunda-feira** o app **não sugere de novo** o resumo da semana fechada. Dá para copiar outra vez só pelo botão **Copiar de novo**, sem mudar o registro original.

## Formato do texto

Linhas em português, nesta ordem:

1. Identificação da semana: segunda a domingo, datas `dd/mm`.
2. Saldo (no domingo).
3. Dias até o pagamento.
4. Disponível por dia.
5. Gasto da semana contra a meta (disponível por dia × 7) e se ficou acima ou dentro.
6. As três maiores categorias.

Valores no mesmo formato da tela (reais em pt-BR).

## Exemplo fictício

Semana 09/11 a 15/11 de 2026, números ilustrativos:

```
Resumo da semana 09/11 a 15/11 (segunda a domingo).
Saldo: R$ 4.000,00.
Dias até o pagamento: 11.
Disponível por dia: R$ 345,45.
Gasto da semana: R$ 110,00 contra meta R$ 2.418,15 (dentro da meta (R$ 2.308,15 de folga)).
Três maiores categorias: 1. Mercado: R$ 50,00; 2. Comida fora: R$ 30,00; 3. Lazer: R$ 20,00.
```

Nenhum valor acima é dado real. A rotina de domingo deve usar este formato, sem repetir na segunda o resumo que já saiu.
