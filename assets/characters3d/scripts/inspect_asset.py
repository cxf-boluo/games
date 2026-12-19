import bpy, json, sys
scene=bpy.context.scene
meshes=[o for o in scene.objects if o.type=='MESH']
tris=0
for o in meshes:
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
xs=[v for o in meshes for v in o.bound_box]
result={'file':bpy.data.filepath,'objects':len(scene.objects),'meshes':len(meshes),'triangles':tris,'materials':len(bpy.data.materials),'collections':[c.name for c in bpy.data.collections],'camera':scene.camera.name if scene.camera else None,'engine':scene.render.engine}
print('ASSET_INSPECT '+json.dumps(result,ensure_ascii=False))
