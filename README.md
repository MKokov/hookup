# Крюк

Игра на один тап для телефона. Герой раскачивается на крюке, тап отпускает его вперёд и вверх, снизу поднимается вода.

Играть: https://mkokov.github.io/hookup/

## Что где лежит

- `index.html`: вся игра, вместе с музыкой и звуками
- `server/worker.js`: посредник для общей таблицы лидеров (Cloudflare Worker)
- ветка `data`, файл `scores.json`: сами рекорды

## Как подключить общую таблицу

1. **Ключ GitHub.** Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Repository access: Only select repositories → `hookup`. Permissions: Contents → Read and write. Больше ничего не включать.
2. **Worker.** В Cloudflare создать Worker, вставить в него код из `server/worker.js` и опубликовать.
3. **Настройки Worker** (Settings → Variables and Secrets):
   - `GITHUB_TOKEN`, тип Secret: ключ из шага 1
   - `REPO`, тип Text: `MKokov/hookup`
   - `ORIGIN`, тип Text: `https://mkokov.github.io` (без косой черты в конце)
4. **Проверка.** Открыть адрес Worker в браузере. Должно показать `{"total":0,"all":[],"today":[]}`.
5. **Игра.** В `index.html` найти строку `const API='';` и вписать адрес Worker между кавычками.

Ключ GitHub нельзя класть в этот репозиторий: он открыт для всех. Его место только в секретах Cloudflare.

## Ники

Ники собираются кубиком из списков `ADJ` и `NOUN`. Списки одинаковые в `index.html` и `server/worker.js`: меняешь слова, меняй в обоих местах и заново вставляй скрипт в Cloudflare. Старые имена, вписанные вручную, остаются у хозяев.
