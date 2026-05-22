# Test 0: Initialize
echo '{"jsonrpc":"2.0","method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}},"id":1}'
echo '{"jsonrpc":"2.0","method":"notifications/initialized","params":{}}'

# Test 1: read_drawio
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"read_drawio","arguments":{"path":"C:/Projects/Test/test.drawio"}},"id":10}'

# Test 2: list_pages
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"list_pages","arguments":{"path":"C:/Projects/Test/test.drawio"}},"id":11}'

# Test 3: validate_drawio (valid file)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"validate_drawio","arguments":{"source":"C:/Projects/Test/test.drawio"}},"id":12}'

# Test 4: validate_drawio (invalid JSON - missing id)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"validate_drawio","arguments":{"source":"{\"pages\":[{\"name\":\"P1\",\"id\":\"p1\",\"cells\":[{\"type\":\"vertex\",\"value\":\"Bad\",\"parent\":\"1\"}]}]}"}},"id":13}'

# Test 5: validate_drawio (invalid JSON - duplicate ID)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"validate_drawio","arguments":{"source":"{\"pages\":[{\"name\":\"P1\",\"id\":\"p1\",\"cells\":[{\"id\":\"a\",\"type\":\"vertex\",\"value\":\"One\",\"parent\":\"1\"},{\"id\":\"a\",\"type\":\"vertex\",\"value\":\"Two\",\"parent\":\"1\"}]}]}"}},"id":14}'

# Test 6: validate_drawio (invalid JSON - edge without source)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"validate_drawio","arguments":{"source":"{\"pages\":[{\"name\":\"P1\",\"id\":\"p1\",\"cells\":[{\"id\":\"e1\",\"type\":\"edge\",\"value\":\"\",\"parent\":\"1\"}]}]}"}},"id":15}'

# Test 7: add_cells
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"add_cells","arguments":{"path":"C:/Projects/Test/test.drawio","cells":"[{\"id\":\"test-1\",\"type\":\"vertex\",\"value\":\"TC1\",\"parent\":\"1\",\"style\":\"rounded=1;fillColor=#ffaaaa;\",\"geometry\":{\"x\":50,\"y\":50,\"w\":100,\"h\":50}},{\"id\":\"test-2\",\"type\":\"edge\",\"value\":\"\",\"parent\":\"1\",\"style\":\"endArrow=classic;\",\"source\":\"test-1\",\"target\":\"2\"}]"}},"id":16}'

# Test 8: add_cells (duplicate - should fail)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"add_cells","arguments":{"path":"C:/Projects/Test/test.drawio","cells":"[{\"id\":\"2\",\"type\":\"vertex\",\"value\":\"Dup\",\"parent\":\"1\"}]"}},"id":17}'

# Test 9: update_cells (change value + color)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"update_cells","arguments":{"path":"C:/Projects/Test/test.drawio","updates":"[{\"id\":\"test-1\",\"value\":\"Updated TC1\",\"style\":\"rounded=1;fillColor=#aaffaa;\"},{\"id\":\"test-2\",\"style\":\"endArrow=classic;strokeColor=#ff0000;strokeWidth=3;\"}]"}},"id":18}'

# Test 10: read_drawio (verify changes)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"read_drawio","arguments":{"path":"C:/Projects/Test/test.drawio"}},"id":19}'

# Test 11: delete_cells
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"delete_cells","arguments":{"path":"C:/Projects/Test/test.drawio","ids":"[\"test-1\",\"test-2\"]"}},"id":20}'

# Test 12: read_drawio (verify cleanup)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"read_drawio","arguments":{"path":"C:/Projects/Test/test.drawio"}},"id":21}'

# Test 13: write_drawio (create new file)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"write_drawio","arguments":{"path":"C:/Projects/Test/test_output.drawio","diagram":"{\"pages\":[{\"name\":\"TestWrite\",\"id\":\"tw1\",\"cells\":[{\"id\":\"n1\",\"type\":\"vertex\",\"value\":\"Written by MCP\",\"parent\":\"1\",\"style\":\"rounded=1;fillColor=#ccccff;\",\"geometry\":{\"x\":100,\"y\":100,\"w\":180,\"h\":60}},{\"id\":\"n2\",\"type\":\"vertex\",\"value\":\"Second\",\"parent\":\"1\",\"style\":\"rounded=1;fillColor=#ffcccc;\",\"geometry\":{\"x\":100,\"y\":250,\"w\":120,\"h\":50}}]}]}"}},"id":22}'

# Test 14: validate_drawio (new file)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"validate_drawio","arguments":{"source":"C:/Projects/Test/test_output.drawio"}},"id":23}'

# Test 15: write_drawio (bad data - should fail validation)
echo '{"jsonrpc":"2.0","method":"tools/call","params":{"name":"write_drawio","arguments":{"path":"C:/Projects/Test/test_bad.drawio","diagram":"{\"pages\":[{\"name\":\"Bad\",\"id\":\"b1\",\"cells\":[{\"id\":\"b1-cell\",\"type\":\"edge\",\"value\":\"No source or target\",\"parent\":\"1\"}]}]}"}},"id":24}'

sleep 1
