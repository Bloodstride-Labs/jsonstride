#include "jsonstride.h"
#include <assert.h>
int main(void) {
    const uint8_t input[] = "{\"a\":[42]}";
    const uint8_t path[] = "/a/0";
    uint8_t output[32];
    int32_t written = js_select(input,sizeof(input)-1,path,4,1,output,sizeof(output));
    assert(written==2 && output[0]=='4' && output[1]=='2');
    int32_t plan[]={-1,2,0,4}, spans[4];
    assert(js_project(input,sizeof(input)-1,path,4,plan,4,spans,4)==2 && spans[2]==6);
    return 0;
}
