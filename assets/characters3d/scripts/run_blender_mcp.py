#!/usr/bin/env python3
import json, os, socket, sys, time
HOST='127.0.0.1'; PORT=9876
request=json.loads(sys.argv[1])
s=socket.create_connection((HOST,PORT),10)
s.settimeout(300)
s.sendall(json.dumps(request, ensure_ascii=False).encode('utf-8')+b'\0')
buf=b''
while b'\0' not in buf:
    c=s.recv(65536)
    if not c: break
    buf+=c
s.close()
print(buf.split(b'\0',1)[0].decode('utf-8',errors='replace'))
