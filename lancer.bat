@echo off
rem Double-cliquez ici pour jouer : ouvre le jeu dans le navigateur, sans rien installer.
rem Laissez la fenetre noire ouverte pendant la partie ; fermez-la pour arreter.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0outils\serveur.ps1"
if errorlevel 1 pause
