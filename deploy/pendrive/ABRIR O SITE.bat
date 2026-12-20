@echo off
title Site do CPRv - modo apresentacao
cd /d "%~dp0"
echo Abrindo o site do CPRv...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0arquivos\servidor.ps1"
