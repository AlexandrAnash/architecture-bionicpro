# Отчет за интервал времени

Airflow в 01:00 UTC публикует партицию за предыдущий календарный день. В ClickHouse каждое показание хранит идентификаторы клиента, протеза и события, а также время с точностью до микросекунды

![download](download.png)
[Скачать пример отчета](prosthesis-report.json)

![Ошибка загрузки по прямому урлу не авторизованного](direct_URL_no_auth.png)
![у авторизованного alex.johnson все хорошо](direct_URL_auth_alex_johnson.png)

![у авторизованного john.doe другой ответ](direct_URL_auth_john_doe.png)