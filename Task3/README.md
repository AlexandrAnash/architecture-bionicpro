![Отчет в S3](S3_after_download.png)
![Первый долго, а дальше быстрее](S3_after_download_browser_network.png)

![Файл на S3](SeaweedFS_report.png)

![Отчет в таблице PG](PG_Table.png)

![Первое скачивание не попало в кэш](miss_cache.png)
![Второе скачивание попало в кэш](hit_cache.png)
![Попали в кэш с nginx](hit_cache_nginx.png)

![Попытка скачать отчет alex.johnson из под john.doe](alex_report_from_nginx.png)

Сброс кэша CDN после регенерации от
```
docker compose exec airflow airflow dags trigger daily_prosthesis_usage \
  --conf '{"report_day":"2026-11-26"}'
```
![Уже не доступен файл после регенерации](invalidate_cache.png)