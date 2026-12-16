## backend/src/main/resources/com/merchantcopilot/sse/repository/mapper/StreamTaskMapper.xml
```xml
<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.merchantcopilot.sse.repository.mapper.StreamTaskMapper">

  <insert id="insert" parameterType="com.merchantcopilot.sse.entity.StreamTask">
    INSERT INTO sse_stream_task (
      id, conversation_id, status, buffer, created_at, updated_at
    ) VALUES (
      #{id}, #{conversationId}, #{status}, #{buffer}, #{createdAt}, #{updatedAt}
    )
  </insert>

  <select id="selectByConversationIdAndStatus" resultType="com.merchantcopilot.sse.entity.StreamTask">
    SELECT * FROM sse_stream_task
    WHERE conversation_id = #{conversationId} AND status = #{status}
    LIMIT 1
  </select>

  <update id="updateBuffer">
    UPDATE sse_stream_task
    SET buffer = #{buffer}, updated_at = #{updatedAt}
    WHERE id = #{id}
  </update>

  <delete id="deleteByUpdatedAtBefore">
    DELETE FROM sse_stream_task
    WHERE updated_at &lt; #{cutoff}
  </delete>

</mapper>
```

## backend/src/main/resources/com/merchantcopilot/rag/repository/mapper/RagDocumentMapper.xml
```xml
<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.merchantcopilot.rag.repository.mapper.RagDocumentMapper">

  <insert id="insert" parameterType="com.merchantcopilot.rag.dto.RagDocument">
    INSERT INTO rag_document (id, source_path, created_at)
    VALUES (#{id}, #{sourcePath}, #{createdAt})
  </insert>

</mapper>
```

## backend/src/main/resources/com/merchantcopilot/rag/repository/mapper/RagChunkMapper.xml
```xml
<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE mapper PUBLIC "-//mybatis.org//DTD Mapper 3.0//EN" "http://mybatis.org/dtd/mybatis-3-mapper.dtd">
<mapper namespace="com.merchantcopilot.rag.repository.mapper.RagChunkMapper">

  <insert id="insert" parameterType="com.merchantcopilot.rag.dto.RagChunk">
    INSERT INTO rag_chunk (id, document_id, content, chunk_index)
    VALUES (#{id}, #{documentId}, #{content}, #{chunkIndex})
  </insert>

</mapper>
```