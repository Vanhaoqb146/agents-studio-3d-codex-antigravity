Option Explicit
Dim fso, shell, rootDir, launchScript, nodeCmd, customNode
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

rootDir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = rootDir
launchScript = rootDir & "\scripts\launch-production.mjs"

customNode = "C:\Program Files\nodejs\node.exe"
If fso.FileExists(customNode) Then
  nodeCmd = """" & customNode & """"
Else
  nodeCmd = "node"
End If

On Error Resume Next
shell.Run nodeCmd & " """ & launchScript & """ --app-mode", 0, False
If Err.Number <> 0 Then
  MsgBox "Khong the khoi dong Agent Studio 3D (" & Err.Description & "). Hay kiem tra Node.js trong PATH.", vbCritical, "Agent Studio 3D"
End If
