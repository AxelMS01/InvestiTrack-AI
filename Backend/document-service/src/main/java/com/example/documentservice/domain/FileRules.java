package com.example.documentservice.domain;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.*;
import java.util.*;
import java.util.zip.*;

/** Pure validation of the bytes that are committed, never of a mutable upload key. */
public final class FileRules {
    private FileRules() { }
    public static final Map<String,String> TYPES=Map.of(
        "pdf","application/pdf","docx","application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","pptx","application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "png","image/png","jpg","image/jpeg","jpeg","image/jpeg","gif","image/gif","txt","text/plain");
    public static String declared(String name,String type,long size,long maximum,String hash) {
        if(name==null||name.isBlank()||name.length()>500||name.contains("/")||name.contains("\\")||name.chars().anyMatch(c->c<32||c==127))throw new IllegalArgumentException("Invalid filename");
        String extension=name.substring(name.lastIndexOf('.')+1).toLowerCase(Locale.ROOT);
        if(!Objects.equals(TYPES.get(extension),type))throw new IllegalArgumentException("Unsupported filename or content type");
        if(size<=0||size>maximum)throw new IllegalArgumentException("Invalid file size");
        if(hash==null||!hash.matches("[0-9a-f]{64}"))throw new IllegalArgumentException("Invalid SHA-256");
        return extension;
    }
    public static String sha256(byte[] bytes) {
        try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));}catch(NoSuchAlgorithmException e){throw new IllegalStateException(e);}
    }
    public static boolean matches(byte[] bytes,String type) {
        if(type.equals("text/plain")) {
            try {
                String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
                return !text.isBlank() && text.codePoints().noneMatch(c->(c<32 && c!='\n' && c!='\r' && c!='\t') || c==127);
            } catch(CharacterCodingException e) { return false; }
        }
        if(type.equals("application/pdf"))return starts(bytes,"%PDF-".getBytes(StandardCharsets.US_ASCII));
        if(type.equals("image/png"))return starts(bytes,new byte[]{(byte)137,80,78,71,13,10,26,10});
        if(type.equals("image/jpeg"))return starts(bytes,new byte[]{(byte)255,(byte)216,(byte)255});
        if(type.equals("image/gif"))return starts(bytes,"GIF87a".getBytes(StandardCharsets.US_ASCII))||starts(bytes,"GIF89a".getBytes(StandardCharsets.US_ASCII));
        String prefix=type.contains("wordprocessingml")?"word/":type.contains("spreadsheetml")?"xl/":type.contains("presentationml")?"ppt/":null;
        if(prefix==null||!starts(bytes,new byte[]{80,75,3,4}))return false;
        boolean content=false,main=false;long expanded=0;int entries=0;
        try(var zip=new ZipInputStream(new ByteArrayInputStream(bytes))) {
            ZipEntry entry;byte[] buffer=new byte[8192];
            while((entry=zip.getNextEntry())!=null) {
                if(++entries>2000||entry.getName().contains("..")||entry.getName().startsWith("/")||entry.getName().toLowerCase(Locale.ROOT).endsWith("vbaproject.bin"))return false;
                content|=entry.getName().equals("[Content_Types].xml");
                main|=entry.getName().equals(prefix+(prefix.equals("word/")?"document.xml":prefix.equals("xl/")?"workbook.xml":"presentation.xml"));
                int count;while((count=zip.read(buffer))!=-1){expanded+=count;if(expanded>100*1024*1024)return false;}
            }
            return content&&main;
        }catch(IOException e){return false;}
    }
    public static boolean matches(Path path,String type) throws IOException {
        if(type.equals("text/plain")) {
            var decoder=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT);
            boolean nonBlank=false;
            try(var reader=new InputStreamReader(Files.newInputStream(path),decoder)) {
                char[] chars=new char[8192];int count;
                while((count=reader.read(chars))!=-1) for(int i=0;i<count;i++) {
                    char c=chars[i];if((c<32&&c!='\n'&&c!='\r'&&c!='\t')||c==127)return false;
                    if(!Character.isWhitespace(c))nonBlank=true;
                }
                return nonBlank;
            } catch(CharacterCodingException e) {return false;}
        }
        try(var stream=Files.newInputStream(path)) {
            byte[] header=stream.readNBytes(8);
            if(type.equals("application/pdf"))return starts(header,"%PDF-".getBytes(StandardCharsets.US_ASCII));
            if(type.equals("image/png"))return starts(header,new byte[]{(byte)137,80,78,71,13,10,26,10});
            if(type.equals("image/jpeg"))return starts(header,new byte[]{(byte)255,(byte)216,(byte)255});
            if(type.equals("image/gif"))return starts(header,"GIF87a".getBytes(StandardCharsets.US_ASCII))||starts(header,"GIF89a".getBytes(StandardCharsets.US_ASCII));
            if(!starts(header,new byte[]{80,75,3,4}))return false;
        }
        String prefix=type.contains("wordprocessingml")?"word/":type.contains("spreadsheetml")?"xl/":type.contains("presentationml")?"ppt/":null;
        if(prefix==null)return false;
        boolean content=false,main=false;long expanded=0;int entries=0;
        try(var zip=new ZipInputStream(Files.newInputStream(path))) {
            ZipEntry entry;byte[] buffer=new byte[8192];
            while((entry=zip.getNextEntry())!=null) {
                if(++entries>2000||entry.getName().contains("..")||entry.getName().startsWith("/")||entry.getName().toLowerCase(Locale.ROOT).endsWith("vbaproject.bin"))return false;
                content|=entry.getName().equals("[Content_Types].xml");
                main|=entry.getName().equals(prefix+(prefix.equals("word/")?"document.xml":prefix.equals("xl/")?"workbook.xml":"presentation.xml"));
                int count;while((count=zip.read(buffer))!=-1){expanded+=count;if(expanded>100*1024*1024)return false;}
            }
            return content&&main;
        }catch(ZipException e){return false;}
    }
    private static boolean starts(byte[] bytes,byte[] prefix) {return bytes.length>=prefix.length&&Arrays.equals(bytes,0,prefix.length,prefix,0,prefix.length);}
}
