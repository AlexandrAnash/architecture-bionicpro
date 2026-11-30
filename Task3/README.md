# Задание 3. S3 и CDN

## Хранение отчета и повторный запрос

После первого скачивания JSON появился в бакете `reports`. Один и тот же файл виден в терминале и в SeaweedFS Filer.

![Список файлов бакета в терминале](S3_after_download.png)

![JSON в SeaweedFS Filer](SeaweedFS_report.png)

В DevTools три одинаковых запроса к `/reports` заняли 367, 149 и 70 мс.

![Время запросов к /reports](S3_after_download_browser_network.png)

В PostgreSQL видна версия обработанных суток за 26 ноября. Она участвует в расчете ключа файла.

![Версия суток в reporting.published_days](PG_Table.png)

На первом запросе `X-Report-Cache: MISS`. API сформировал файл и записал его в S3.

![Промах кеша отчета](miss_cache.png)

На повторном запросе `X-Report-Cache: HIT`. Готовый отчет уже есть в S3.

![Попадание в кеш отчета при повторном запросе](hit_cache.png)

При прямом открытии `/reports` DevTools также показывает `X-Report-Cache: HIT`.

![Заголовок X-Report-Cache при прямом запросе](hit_cache_nginx.png)

## Доступ по ссылке и обновление данных

`john.doe` открыл ссылку на файл `alex.johnson` и получил `403`.

![Запрет скачивания чужого отчета](alex_report_from_nginx.png)

После повторной публикации 26 ноября старая ссылка вернула `403`.

```sh
docker compose exec airflow airflow dags trigger daily_prosthesis_usage \
  --conf '{"report_day":"2026-11-26"}'
```

![Отказ по старой ссылке после обновления суток](invalidate_cache.png)
