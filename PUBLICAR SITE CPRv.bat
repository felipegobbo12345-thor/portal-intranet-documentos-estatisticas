@echo off
rem Sobe para o servidor da intranet tudo o que mudou no site, depois da sua aprovacao.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\publicar-intranet.ps1"
