КАК ЗАПУСТИТЬ НА RENDER

1. Распакуй zip.
2. На github.com создай новый репозиторий (например crust).
3. "Add file" -> "Upload files": загрузи server.js, package.json, index.html, render.yaml -> Commit.
   Все файлы должны лежать в корне репозитория.
4. На render.com: New -> Blueprint -> выбери этот репозиторий -> Apply.
   Настройки возьмутся из render.yaml сами.
   Или вручную: New -> Web Service -> выбери этот репозиторий.
     Language:      Node
     Build Command: npm install
     Start Command: npm start
     Instance Type: Free
5. Дождись статуса Live и открой адрес вида https://ИМЯ.onrender.com
   Этот адрес дай друзьям. Игра сама подключится к этому серверу.

Если уже есть сервис на Render, просто замени файлы в его репозитории.

Бесплатный сервер засыпает после 15 минут без активности,
первый вход после этого может грузиться около минуты.
