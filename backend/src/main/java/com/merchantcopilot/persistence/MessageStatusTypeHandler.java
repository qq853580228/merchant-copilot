package com.merchantcopilot.persistence;

import com.merchantcopilot.model.MessageStatus;
import org.apache.ibatis.type.BaseTypeHandler;
import org.apache.ibatis.type.JdbcType;
import org.apache.ibatis.type.MappedTypes;
import org.springframework.stereotype.Component;

import java.sql.CallableStatement;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;

@Component
@MappedTypes(MessageStatus.class)
public class MessageStatusTypeHandler extends BaseTypeHandler<MessageStatus> {

    @Override
    public void setNonNullParameter(PreparedStatement ps, int i, MessageStatus parameter, JdbcType jdbcType)
            throws SQLException {
        ps.setString(i, parameter.getValue());
    }

    @Override
    public MessageStatus getNullableResult(ResultSet rs, String columnName) throws SQLException {
        return toStatus(rs.getString(columnName));
    }

    @Override
    public MessageStatus getNullableResult(ResultSet rs, int columnIndex) throws SQLException {
        return toStatus(rs.getString(columnIndex));
    }

    @Override
    public MessageStatus getNullableResult(CallableStatement cs, int columnIndex) throws SQLException {
        return toStatus(cs.getString(columnIndex));
    }

    private static MessageStatus toStatus(String value) {
        return value == null ? null : MessageStatus.fromValue(value);
    }
}
