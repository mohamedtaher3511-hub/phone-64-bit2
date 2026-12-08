# Keep Compose & JNI runtime symbols
-keepattributes Signature,InnerClasses,EnclosingMethod
-keep class com.droidforge.virtualphone.vm.GuestVmEngine { *; }
-keep class com.droidforge.virtualphone.vm.VmEventListener { *; }
-keep class com.droidforge.virtualphone.vm.AndroidBootStage { *; }
-keep class com.droidforge.virtualphone.vm.AndroidDisplayBridge { *; }
-keep class com.droidforge.virtualphone.vm.AndroidGuestManager { *; }
