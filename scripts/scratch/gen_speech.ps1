Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SetOutputToWaveFile("C:\Users\KIIT0001\Desktop\project\Study Budy\speech.wav")
$synth.Speak("Welcome to this video lecture on vectors and semantic search. We will learn how chunks are embedded into Qdrant and retrieved using LangChain and BAAI models.")
$synth.Dispose()
