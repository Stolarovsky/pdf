; PDF Studio: rejestracja jako program do otwierania PDF (Windows 10/11, instalacja dla bieżącego użytkownika).
; Własny ProgID zamiast fileAssociations z electron-builder, bo od v27 ich ProgID jest generowany,
; a wpisy Capabilities/RegisteredApplications muszą wskazywać konkretny identyfikator.
; Po instalacji aplikacja pojawia się w „Otwórz za pomocą” oraz w Ustawienia → Aplikacje domyślne → PDF Studio.

!define PDFSTUDIO_PROGID "PDFStudio.Document"
!define PDFSTUDIO_CAPS "Software\PDFStudio\Capabilities"

!macro customInstall
  WriteRegStr HKCU "Software\Classes\${PDFSTUDIO_PROGID}" "" "Dokument PDF"
  WriteRegStr HKCU "Software\Classes\${PDFSTUDIO_PROGID}" "FriendlyTypeName" "Dokument PDF"
  WriteRegStr HKCU "Software\Classes\${PDFSTUDIO_PROGID}\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\${PDFSTUDIO_PROGID}\shell\open" "FriendlyAppName" "PDF Studio"
  WriteRegStr HKCU "Software\Classes\${PDFSTUDIO_PROGID}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr HKCU "Software\Classes\.pdf\OpenWithProgids" "${PDFSTUDIO_PROGID}" ""
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".pdf" ""
  WriteRegStr HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  WriteRegStr HKCU "${PDFSTUDIO_CAPS}" "ApplicationName" "PDF Studio"
  WriteRegStr HKCU "${PDFSTUDIO_CAPS}" "ApplicationDescription" "Przeglądarka PDF z interaktywnymi formularzami"
  WriteRegStr HKCU "${PDFSTUDIO_CAPS}" "ApplicationIcon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "${PDFSTUDIO_CAPS}\FileAssociations" ".pdf" "${PDFSTUDIO_PROGID}"
  WriteRegStr HKCU "${PDFSTUDIO_CAPS}\MimeAssociations" "application/pdf" "${PDFSTUDIO_PROGID}"
  WriteRegStr HKCU "Software\RegisteredApplications" "PDF Studio" "${PDFSTUDIO_CAPS}"

  ; Odświeżenie skojarzeń w Eksploratorze.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegValue HKCU "Software\RegisteredApplications" "PDF Studio"
  DeleteRegKey HKCU "Software\PDFStudio"
  DeleteRegValue HKCU "Software\Classes\.pdf\OpenWithProgids" "${PDFSTUDIO_PROGID}"
  DeleteRegKey HKCU "Software\Classes\${PDFSTUDIO_PROGID}"
  DeleteRegKey HKCU "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
