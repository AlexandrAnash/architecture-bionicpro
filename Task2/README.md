# Задание 2. Отчет за интервал времени

Airflow в 01:00 UTC публикует данные за предыдущие сутки. ClickHouse хранит показания с точностью до микросекунды.

В приложении можно выбрать дату и время начала и конца периода и скачать JSON.

![Выбор периода и сохранение отчета](download.png)

[Пример скачанного отчета](prosthesis-report.json)

Без сессии прямой запрос к `/reports` возвращает `authenticated: false`.

![Ответ на запрос отчета без входа](direct_URL_no_auth.png)

За один и тот же период `alex.johnson` получил только `P-17`, а `john.doe` — только `P-23`.

![Ответ API для alex.johnson с протезом P-17](direct_URL_auth_alex_johnson.png)

![Ответ API для john.doe с протезом P-23](direct_URL_auth_john_doe.png)
